// Adapted from escape-from-duckov-mod@057c3df for one PE file.
using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Reflection.Emit;
using System.Reflection.Metadata;
using System.Reflection.Metadata.Ecma335;
using System.Reflection.PortableExecutable;

// Scan ECMA-335 metadata and IL without loading inspected assemblies into the CLR.
static class References
{
    sealed record Target(string Type, Dictionary<int,Member> Members);
    sealed record Member(string Name, string Signature, string Kind, string Display);
    // ILSpy search uses dotted nested names and omits the CLR generic arity.
    static string SearchName(string name) => name.Contains('`')
        ? System.Text.RegularExpressions.Regex.Replace(name.Replace('+', '.'), @"`[0-9]+", "")
        : name.Replace('+', '.');

    public static object Scan(string path, string target, string member, string access, int offset, int limit)
    {
        access ??= "all";
        // Accept open generic declarations printed by search and members, preserving arity.
        if (target.Contains('<'))
            target = System.Text.RegularExpressions.Regex.Replace(target, @"(?<=\w)<\w+(?:,\s*\w+)*>",
                m => "`" + (1 + m.Value.Count(c => c == ',')));
        Target selected = null;
        using var pe = new PEReader(File.OpenRead(path));
        var md = pe.GetMetadataReader();
        foreach (var h in md.TypeDefinitions)
        {
            var t = md.GetTypeDefinition(h);
            var full = TypeName(md, h);
            if (full != target && full.Replace('+', '.') != target && SearchName(full) != target) continue;
            if (selected != null) return new { status = "ambiguous" };
            var members = new Dictionary<int,Member>();
            foreach (var f in t.GetFields())
            {
                var field = md.GetFieldDefinition(f);
                if (md.GetString(field.Name) != member) continue;
                var sig = field.DecodeSignature(Types.Instance, null);
                members[MetadataTokens.GetToken(f)] = new(member, sig, "FIELD", $"FIELD {sig} {full}.{member}");
            }
            void Add(MethodDefinitionHandle method, string kind)
            {
                if (method.IsNil) return;
                var def = md.GetMethodDefinition(method);
                var name = md.GetString(def.Name);
                var sig = def.DecodeSignature(Types.Instance, null);
                members[MetadataTokens.GetToken(method)] = new(name, Signature(sig), kind, $"{(kind == "METHOD" ? kind : "PROPERTY")} {sig.ReturnType} {full}.{MethodName(md, def, name, sig)}");
            }
            foreach (var prop in t.GetProperties())
            {
                var p = md.GetPropertyDefinition(prop);
                if (md.GetString(p.Name) != member) continue;
                var a = p.GetAccessors();
                Add(a.Getter, "READ");
                Add(a.Setter, "WRITE");
            }
            foreach (var m in t.GetMethods())
                if (md.GetString(md.GetMethodDefinition(m).Name) == member) Add(m, "METHOD");
            selected = new(full, members);
        }
        if (selected == null || selected.Members.Count == 0) return new { status = "missing" };
        if (!selected.Members.Values.Any(m => access == "all" || m.Kind switch
        {
            "FIELD" => access is "read" or "write" or "address",
            "METHOD" => access is "call" or "method_ref",
            _ => access == m.Kind.ToLowerInvariant()
        }))
            return new { status = "invalid" };
        var hits = ReadCalls(pe, md, selected, access);
        return new {
            status = "ok",
            targets = selected.Members.Values.Select(m => m.Display),
            total = hits.Count,
            rows = hits.Skip(offset).Take(limit).Select(h => new { text = h.Text, sites = h.Sites })
        };
    }

    static string Parameters(MethodSignature<string> sig) => "(" + string.Join(", ", sig.ParameterTypes) + ")";
    static string MethodName(MetadataReader md, MethodDefinition def, string name, MethodSignature<string> sig)
    {
        var parameters = sig.ParameterTypes.ToArray();
        foreach (var h in def.GetParameters())
        {
            var parameter = md.GetParameter(h);
            int i = parameter.SequenceNumber - 1;
            if (i < 0) continue; // Sequence zero describes the return value.
            if (parameters[i].EndsWith("&", StringComparison.Ordinal))
            {
                var modifier = (parameter.Attributes & ParameterAttributes.Out) != 0 ? "out " :
                    (parameter.Attributes & ParameterAttributes.In) != 0 ? "in " : "ref ";
                parameters[i] = modifier + parameters[i][..^1];
            }
            if (!parameter.Name.IsNil) parameters[i] += " " + md.GetString(parameter.Name);
        }
        return name + (sig.GenericParameterCount == 0 ? "" : "``" + sig.GenericParameterCount)
            + "(" + string.Join(", ", parameters) + ")";
    }
    static string Signature(MethodSignature<string> sig) =>
        $"{sig.Header.RawValue}:{sig.GenericParameterCount}:{sig.ReturnType}{Parameters(sig)}";

    static string TypeName(MetadataReader md, EntityHandle handle, int depth = 0)
    {
        if (depth > 64) throw new BadImageFormatException();
        StringHandle name, ns;
        if (handle.Kind == HandleKind.TypeDefinition)
        {
            var t = md.GetTypeDefinition((TypeDefinitionHandle)handle);
            name = t.Name; ns = t.Namespace;
            if (t.IsNested) return TypeName(md, t.GetDeclaringType(), depth + 1) + "+" + md.GetString(name);
        }
        else
        {
            var t = md.GetTypeReference((TypeReferenceHandle)handle);
            name = t.Name; ns = t.Namespace;
            if (t.ResolutionScope.Kind == HandleKind.TypeReference)
                return TypeName(md, t.ResolutionScope, depth + 1) + "+" + md.GetString(name);
        }
        return (ns.IsNil ? "" : md.GetString(ns) + ".") + md.GetString(name);
    }

    // MemberRef tokens are local to a module. Never compare their row numbers across DLLs.
    static Dictionary<int,Member> ResolveTokens(MetadataReader md, Target target)
    {
        var tokens = new Dictionary<int,Member>(target.Members);
        var names = target.Members.Values.Select(m => m.Name).ToHashSet();
        foreach (var h in md.MemberReferences)
        {
            var mr = md.GetMemberReference(h);
            var name = md.GetString(mr.Name);
            if (!names.Contains(name)) continue;
            var parent = mr.Parent;
            if (parent.Kind == HandleKind.TypeSpecification)
            {
                var blob = md.GetBlobReader(md.GetTypeSpecification((TypeSpecificationHandle)parent).Signature);
                if (blob.ReadSignatureTypeCode() != SignatureTypeCode.GenericTypeInstance ||
                    blob.ReadSignatureTypeCode() != SignatureTypeCode.TypeHandle) continue;
                parent = blob.ReadTypeHandle();
            }
            if (parent.Kind != HandleKind.TypeDefinition || TypeName(md, parent) != target.Type) continue;
            var sig = mr.GetKind() == MemberReferenceKind.Field ? mr.DecodeFieldSignature(Types.Instance, null)
                : Signature(mr.DecodeMethodSignature(Types.Instance, null));
            var member = target.Members.Values.FirstOrDefault(m => m.Name == name && m.Signature == sig);
            if (member != null) tokens[MetadataTokens.GetToken(h)] = member;
            else throw new BadImageFormatException($"Unresolved {target.Type}.{name} signature at 0x{MetadataTokens.GetToken(h):X8}");
        }
        for (int i = 1; i <= md.GetTableRowCount(TableIndex.MethodSpec); i++)
        {
            var h = MetadataTokens.MethodSpecificationHandle(i);
            var method = md.GetMethodSpecification(h).Method;
            if (tokens.TryGetValue(MetadataTokens.GetToken(method), out var member))
                tokens[MetadataTokens.GetToken(h)] = member;
        }
        return tokens;
    }

    static readonly Dictionary<ushort,OpCode> Codes = typeof(OpCodes)
        .GetFields(BindingFlags.Static | BindingFlags.Public).Where(f => f.FieldType == typeof(OpCode))
        .Select(f => (OpCode)f.GetValue(null)).ToDictionary(op => unchecked((ushort)op.Value));

    static int OperandSize(OperandType type, ref BlobReader il) => type switch
    {
        OperandType.InlineNone => 0,
        OperandType.ShortInlineBrTarget or OperandType.ShortInlineI or OperandType.ShortInlineVar => 1,
        OperandType.InlineVar => 2,
        OperandType.InlineI8 or OperandType.InlineR => 8,
        OperandType.InlineSwitch => checked(4 * (int)il.ReadUInt32()),
        _ => 4
    };

    static List<(string Text, int Sites)> ReadCalls(PEReader pe, MetadataReader md, Target target, string access)
    {
        var tokens = ResolveTokens(md, target);
        var rows = new List<(string Text, int Sites)>();
        foreach (var h in md.MethodDefinitions)
        {
            var method = md.GetMethodDefinition(h);
            if (method.RelativeVirtualAddress == 0 ||
                (method.ImplAttributes & MethodImplAttributes.CodeTypeMask) != MethodImplAttributes.IL) continue;
            var il = pe.GetMethodBody(method.RelativeVirtualAddress).GetILReader();
            Dictionary<(Member,string),List<int>> groups = null;
            while (il.RemainingBytes > 0)
            {
                int offset = il.Offset;
                ushort code = il.ReadByte();
                if (code == 0xfe) code = (ushort)(0xfe00 | il.ReadByte());
                if (!Codes.TryGetValue(code, out var op)) throw new BadImageFormatException("Invalid IL opcode");
                if (op.OperandType is not (OperandType.InlineMethod or OperandType.InlineField))
                {
                    int skip = OperandSize(op.OperandType, ref il);
                    il.Offset = checked(il.Offset + skip);
                    continue;
                }
                if (!tokens.TryGetValue(il.ReadInt32(), out var m)) continue;
                var kind = op.Name switch
                {
                    "call" or "callvirt" or "jmp" => m.Kind is "READ" or "WRITE" ? m.Kind : "CALL",
                    "newobj" => "NEW",
                    "ldfld" or "ldsfld" => "READ",
                    "stfld" or "stsfld" => "WRITE",
                    "ldflda" or "ldsflda" => "ADDRESS",
                    "ldftn" or "ldvirtftn" => "METHOD_REF",
                    _ => null
                };
                if (kind == null || (access != "all" && access != (kind == "NEW" ? "call" : kind.ToLowerInvariant()))) continue;
                groups ??= new();
                if (!groups.TryGetValue((m,kind), out var offsets)) groups[(m,kind)] = offsets = new();
                offsets.Add(offset);
            }
            if (groups == null) continue;
            var type = TypeName(md, method.GetDeclaringType());
            var name = md.GetString(method.Name);
            var signature = method.DecodeSignature(Types.Instance, null);
            var caller = signature.ReturnType + " " + type + "." + MethodName(md, method, name, signature);
            // Keep the emitted IL owner and add the source method on C# state machines.
            int open = type.LastIndexOf("+<", StringComparison.Ordinal), close = type.LastIndexOf(">d__", StringComparison.Ordinal);
            if (name == "MoveNext" && open >= 0 && close > open + 2)
                caller = type[..open] + "." + type[(open+2)..close] + " [generated: " + caller + "]";
            else if (name.Contains('<') || type.Contains('<')) caller += " [generated]";
            foreach (var ((member, kind), offsets) in groups)
            {
                var positions = string.Join(",", offsets.Take(16).Select(i => $"IL_{i:X4}"));
                if (offsets.Count > 16) positions += ",...";
                rows.Add(($"{kind} {caller} count={offsets.Count} {positions} -> {member.Display}", offsets.Count));
            }
        }
        return rows;
    }

    // Decode signatures identically for MethodDef and MemberRef despite different token indices.
    sealed class Types : ISignatureTypeProvider<string,object>
    {
        public static readonly Types Instance = new();
        public string GetArrayType(string t, ArrayShape shape) => t + "[" + new string(',', shape.Rank - 1) + "]";
        public string GetByReferenceType(string t) => t + "&";
        public string GetFunctionPointerType(MethodSignature<string> s) => "fn:" + Signature(s);
        public string GetGenericInstantiation(string t, ImmutableArray<string> args) => t + "<" + string.Join(",", args) + ">";
        public string GetGenericMethodParameter(object context, int i) => "!!" + i;
        public string GetGenericTypeParameter(object context, int i) => "!" + i;
        public string GetModifiedType(string mod, string t, bool required) => t + (required ? " modreq(" : " modopt(") + mod + ")";
        public string GetPinnedType(string t) => t;
        public string GetPointerType(string t) => t + "*";
        public string GetPrimitiveType(PrimitiveTypeCode code) => "System." + code;
        public string GetSZArrayType(string t) => t + "[]";
        public string GetTypeFromDefinition(MetadataReader r, TypeDefinitionHandle h, byte kind) => TypeName(r, h);
        public string GetTypeFromReference(MetadataReader r, TypeReferenceHandle h, byte kind) => TypeName(r, h);
        public string GetTypeFromSpecification(MetadataReader r, object context, TypeSpecificationHandle h, byte kind) =>
            r.GetTypeSpecification(h).DecodeSignature(this, context);
    }
}
