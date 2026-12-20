using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection.Metadata;
using System.Text;
using System.Threading;
using ICSharpCode.Decompiler;
using ICSharpCode.Decompiler.CSharp;
using ICSharpCode.Decompiler.Disassembler;
using ICSharpCode.Decompiler.Metadata;
using ICSharpCode.Decompiler.TypeSystem;

static class ApiProbe
{
    // With --dll *, scan the non-framework DLLs under --managed.
    // Skip engine and .NET libraries to avoid scanning hundreds of dependencies.
    // Keep game-specific assembly names in callers so other games can reuse the probe.
    static readonly string[] FrameworkDllPrefixes =
    {
        "UnityEngine", "Unity.", "UnityEditor", "System", "mscorlib", "netstandard",
        "Microsoft.", "Mono.", "nunit", "JetBrains", "Bee.", "PlayerConnection",
        "Newtonsoft", "com.unity",
    };
    static bool IsFrameworkDll(string file) =>
        FrameworkDllPrefixes.Any(p => Path.GetFileName(file).StartsWith(p, StringComparison.OrdinalIgnoreCase));

    static int Main(string[] args)
    {
        // Windows console code pages vary. The caller decodes stdout as UTF-8.
        try { Console.OutputEncoding = System.Text.Encoding.UTF8; } catch { }
        var opt = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var missing = new List<string>();
        // Require a value for each listed option, including the final argument.
        for (int i = 0; i < args.Length; i++)
        {
            if (!args[i].StartsWith("--")) continue;
            var key = args[i].Substring(2);
            if (i + 1 < args.Length && !args[i + 1].StartsWith("--")) { opt[key] = args[++i]; continue; }
            opt[key] = "true";
            missing.Add(key);
        }
        var known = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            { "managed", "action", "dll", "target", "member", "limit", "offset", "out", "budget", "access" };
        var unknown = opt.Keys.Where(k => !known.Contains(k)).OrderBy(k => k, StringComparer.Ordinal).ToList();
        if (unknown.Count > 0 || missing.Count > 0)
        {
            foreach (var k in unknown)
                Console.Error.WriteLine($"api-probe: unknown option --{k} (known: {string.Join(" ", known.OrderBy(x => x, StringComparer.Ordinal))})");
            foreach (var k in missing)
                Console.Error.WriteLine($"api-probe: option --{k} needs a value");
            return 2;
        }
        var managed = Get(opt, "managed");
        var action = Get(opt, "action");
        var dllArg = Get(opt, "dll");
        if (dllArg == null)
        {
            Console.Error.WriteLine("api-probe: --dll is required (a DLL name without .dll, a comma list, an absolute path, or '*' for every non-framework DLL under --managed)");
            return 2;
        }
        var target = Get(opt, "target");
        var member = Get(opt, "member");
        int limit = int.TryParse(Get(opt, "limit"), out var ln) ? ln : 2000;
        int offset = int.TryParse(Get(opt, "offset"), out var ofs) ? Math.Max(0, ofs) : 0;
        if (managed == null || action == null)
        {
            Console.Error.WriteLine("usage: api-probe --managed <dir> --dll <name[,name]|path|*> --action <search|members|decompile|il|strings|references|dump> [--access <kind>] [--target <t>] [--member <m>] [--limit N] [--offset N] [--out <dir> --budget <bytes>]");
            return 2;
        }
        if (action is not ("search" or "members" or "decompile" or "il" or "strings" or "references" or "dump"))
        {
            Console.Error.WriteLine($"api-probe: unknown action '{action}' (known: search members decompile il strings references dump)");
            return 2;
        }
        // `dump` writes a tree instead of answering about one type.
        var outDir = Get(opt, "out");
        long budget = long.TryParse(Get(opt, "budget"), out var bg) ? bg : 0;
        if (action == "dump")
        {
            if (string.IsNullOrWhiteSpace(outDir))
            { Console.Error.WriteLine("api-probe: action 'dump' needs --out <dir>"); return 2; }
        }
        else if (outDir != null)
        {
            Console.Error.WriteLine($"api-probe: --out is only used by action 'dump' (action is '{action}')");
            return 2;
        }
        // A missing required target is a usage error.
        if (action is "members" or "decompile" or "il" && string.IsNullOrWhiteSpace(target))
        {
            Console.Error.WriteLine($"api-probe: action '{action}' needs --target <TypeName>");
            return 2;
        }
        foreach (var k in new[] { "limit", "offset" })
        {
            var v = Get(opt, k);
            if (v != null && !int.TryParse(v, out _))
            { Console.Error.WriteLine($"api-probe: --{k} needs an integer, got '{v}'"); return 2; }
        }
        var access = Get(opt, "access");
        if (access != null && action != "references")
        { Console.Error.WriteLine("api-probe: --access requires references"); return 2; }
        var dlls = ResolveDlls(managed, dllArg);
        if (dlls.Count == 0) { Console.Error.WriteLine($"api-probe: no DLL matched '{dllArg}' under {managed}"); return 1; }
        if (dllArg != "*" && !dllArg.Contains('*'))
        {
            // Warn about missing exact names only. A wildcard can match multiple files,
            // so a literal comparison would issue a false warning.
            // Preserve dots in names such as MyGame.Data.
            var got = new HashSet<string>(dlls.Select(DllStem), StringComparer.OrdinalIgnoreCase);
            var absent = dllArg.Split(',').Select(x => x.Trim()).Where(x => x.Length > 0)
                .Where(w => !got.Contains(DllStem(w))).ToList();
            if (absent.Count > 0)
                Console.Error.WriteLine($"api-probe: --dll matched nothing for: {string.Join(", ", absent)} (searched under {managed})");
        }

        if (action == "references")
        {
            if (dlls.Count != 1 || dllArg.Contains(',') || dllArg.Contains('*') ||
                !Path.GetFileName(dlls[0]).Equals("Terraria.exe", StringComparison.OrdinalIgnoreCase) ||
                string.IsNullOrWhiteSpace(target) || string.IsNullOrWhiteSpace(member))
            { Console.Error.WriteLine("api-probe: references requires Terraria.exe, target and member"); return 2; }
            try
            {
                var page = References.Scan(dlls[0], target, member, access, offset, limit);
                Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(page));
                return 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"api-probe: references failed: {ex.Message}");
                return 1;
            }
        }
        var outLines = new List<string>();
        int failedDlls = 0;                                  // Count parse failures separately from valid output.
        if (action == "dump")
            return DumpAll(dlls, managed, outDir!, budget);
        foreach (var dll in dlls)
        {
            try
            {
                var lines = RunOne(dll, managed, action, target, member, offset, limit);
                outLines.AddRange(lines);
            }
            catch (Exception ex)
            {
                failedDlls++;
                outLines.Add($"## {Path.GetFileName(dll)}\n# ERROR: {ex.Message}");
            }
        }
        if (failedDlls == 0 && outLines.Count > 0 && action is "members" or "decompile" or "il")
        {
            // Decompile can return several lines per entry. Keep the title outside the body offset.
            var body = string.Join("\n", outLines.Skip(1)).ReplaceLineEndings("\n").TrimEnd('\n');
            Console.WriteLine(outLines[0]);
            if (body.Length > 0)
                foreach (var line in body.Split('\n').Skip(offset).Take(limit))
                    Console.WriteLine(line);
            return 0;
        }
        bool legalEmpty = false;
        if (outLines.Count == 0 && action is "search" or "strings")
        {
            legalEmpty = true;
            outLines.Add($"# {action}: 0 match(es) for '{target}' in {dlls.Count} DLL(s) — this is a legal empty result");
        }
        if (outLines.Count == 0)
        {
            // Include the searched DLLs and possible type matches when a lookup fails.
            outLines.Add($"# ERROR: no result for target='{target}' member='{member}' in {dlls.Count} DLL(s)");
            outLines.Add($"#   searched: {string.Join(", ", dlls.Select(Path.GetFileName))}");
            var all = ResolveDlls(managed, "*");
            if (all.Count > dlls.Count)
            {
                var others = all.Select(DllStem).Where(n => !dlls.Select(DllStem).Contains(n, StringComparer.OrdinalIgnoreCase)).ToList();
                outLines.Add($"#   the type may live in another DLL - pass --dll <name> or --dll '*' (other non-framework DLLs: {string.Join(", ", others.Take(8))}{(others.Count > 8 ? ", …" : "")})");
            }
            else outLines.Add("#   --dll '*' already scanned every non-framework DLL under --managed; check the type name (search with a shorter substring)");
            var sug = SuggestTypes(dlls, managed, target);
            if (sug.Count > 0) outLines.Add($"#   did you mean: {string.Join(", ", sug)}?");
        }

        var text = string.Join("\n", outLines);
        if (failedDlls > 0 || action is not ("search" or "strings"))
        {
            var lines2 = text.Split('\n');
            if (lines2.Length > limit) text = string.Join("\n", lines2.Take(limit)) + $"\n... ({lines2.Length - limit} more lines truncated)";
        }
        Console.Write(text);
        if (!text.EndsWith("\n")) Console.WriteLine();
        // Exit 1 for missing targets or parse failures. Valid empty results carry a warning and exit 0.
        if (failedDlls > 0) return 1;
        if (legalEmpty) return 0;
        return outLines.Count > 0 && outLines[0].StartsWith("# ERROR:") ? 1 : 0;
    }

    /// Suggest similar type names only when the search returns no matches.
    static List<string> SuggestTypes(List<string> dlls, string managed, string target, int max = 3)
    {
        var w = (target ?? "").Trim();
        var res = new List<string>();
        if (w.Length == 0) return res;
        foreach (var dll in dlls)
        {
            if (res.Count >= max) break;
            try
            {
                var pe = new PEFile(dll);
                var resolver = new UniversalAssemblyResolver(dll, false, pe.Metadata.DetectTargetFrameworkId());
                resolver.AddSearchDirectory(managed);
                var dc = new CSharpDecompiler(pe, resolver, new DecompilerSettings());
                foreach (var t in dc.TypeSystem.MainModule.TypeDefinitions)
                {
                    if (res.Count >= max) break;
                    if (!Visible(dll, t)) continue;
                    var n = t.Name;
                    if (n.Equals(w, StringComparison.Ordinal)) continue;
                    if (n.IndexOf(w, StringComparison.OrdinalIgnoreCase) >= 0 || w.IndexOf(n, StringComparison.OrdinalIgnoreCase) >= 0
                        || Levenshtein(n.ToLowerInvariant(), w.ToLowerInvariant()) <= 2)
                        res.Add(t.FullName);
                }
            }
            catch { }
        }
        return res;
    }

    static int Levenshtein(string a, string b)
    {
        var d = new int[a.Length + 1, b.Length + 1];
        for (int i = 0; i <= a.Length; i++) d[i, 0] = i;
        for (int j = 0; j <= b.Length; j++) d[0, j] = j;
        for (int i = 1; i <= a.Length; i++)
            for (int j = 1; j <= b.Length; j++)
            {
                var cost = a[i - 1] == b[j - 1] ? 0 : 1;
                d[i, j] = Math.Min(Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1), d[i - 1, j - 1] + cost);
            }
        return d[a.Length, b.Length];
    }

    static string Get(Dictionary<string, string> o, string k) => o.TryGetValue(k, out var v) ? v : null;

    /// Strip only a trailing .dll so that MyGame.Data keeps its .Data suffix.
    static string DllStem(string x)
    {
        var n = Path.GetFileName(x);
        return n.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || n.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) ? n.Substring(0, n.Length - 4) : n;
    }

    static List<string> ResolveDlls(string managed, string dllArg)
    {
        if (dllArg == "*")
        {
            try
            {
                return Directory.GetFiles(managed, "*.dll")
                    .Where(p => !IsFrameworkDll(p))
                    .OrderBy(x => x, StringComparer.OrdinalIgnoreCase)
                    .ToList();
            }
            catch (Exception e)
            {
                Console.Error.WriteLine($"api-probe: cannot list '*.dll' under '{managed}': {e.Message}");
                return new List<string>();
            }
        }
        var list = new List<string>();
        var all = (Func<List<string>>)(() =>
        {
            try { return Directory.GetFiles(managed, "*.dll").ToList(); }
            catch { return new List<string>(); }
        });
        foreach (var raw in dllArg.Split(','))
        {
            var n = raw.Trim();
            if (n.Length == 0) continue;
            if (n.Contains('*'))
            {
                // Match patterns such as MyGame.* and Unity*.dll against file names.
                // The caller selects the game assemblies.
                var rx = "^" + System.Text.RegularExpressions.Regex.Escape(
                    n.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) ? n : n + ".dll")
                    .Replace(@"\*", ".*") + "$";
                var re = new System.Text.RegularExpressions.Regex(rx, System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                foreach (var f in all().OrderBy(x => x, StringComparer.OrdinalIgnoreCase))
                    if (re.IsMatch(Path.GetFileName(f))) list.Add(f);
                continue;
            }
            var p = Path.Combine(managed, n.EndsWith(".dll") || n.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? n : n + ".dll");
            if (File.Exists(p)) list.Add(p);
        }
        return list.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    /// Write a searchable tree per DLL with one file per top-level type.
    /// Nested types already appear in their parents. Separate dumps would duplicate the parent.
    /// Skip compiler-generated names containing angle brackets because the parent includes the lambdas.
    static int DumpAll(List<string> dlls, string managed, string outRoot, long budget)
    {
        long totalBytes = 0;
        int totalFiles = 0;
        var summaries = new List<string>();
        // What produced this tree. The caller records it in its MANIFEST; an
        // empty version field would look like a defect rather than "unknown".
        var decompiler = typeof(CSharpDecompiler).Assembly.GetName();
        Console.WriteLine($"# tool {decompiler.Name} {decompiler.Version}");
        foreach (var dll in dlls)
        {
            var asm = DllStem(dll);
            var asmOut = Path.Combine(outRoot, asm);
            int ok = 0, skipped = 0, failed = 0;
            long bytes = 0;
            try
            {
                var pe = new PEFile(dll);
                var resolver = new UniversalAssemblyResolver(dll, false, pe.Metadata.DetectTargetFrameworkId());
                resolver.AddSearchDirectory(managed);
                var settings = new DecompilerSettings { ThrowOnAssemblyResolveErrors = false };
                var dc = new CSharpDecompiler(pe, resolver, settings);
                foreach (var t in dc.TypeSystem.MainModule.TypeDefinitions)
                {
                    var full = t.FullName;
                    if (full.Contains("<>") || full.StartsWith("<")) { skipped++; continue; }
                    if (t.DeclaringType != null) { skipped++; continue; }
                    var safe = System.Text.RegularExpressions.Regex.Replace(full, @"[^A-Za-z0-9_.\-]", "_");
                    var parts = safe.Split('.');
                    var file = parts.Length > 1
                        ? Path.Combine(asmOut, Path.Combine(parts[..^1]), parts[^1] + ".cs")
                        : Path.Combine(asmOut, safe + ".cs");
                    try
                    {
                        var code = dc.DecompileTypeAsString(t.FullTypeName);
                        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
                        if (File.Exists(file)) file = Path.ChangeExtension(file, $"type-{ok}.cs");
                        File.WriteAllText(file, code);
                        ok++;
                        bytes += System.Text.Encoding.UTF8.GetByteCount(code);
                    }
                    catch (Exception e)
                    {
                        failed++;
                        if (failed <= 5) Console.WriteLine($"# FAIL {full}: {e.GetType().Name}: {e.Message}");
                    }
                }
            }
            catch (Exception e)
            {
                Console.Error.WriteLine($"api-probe: cannot read {dll}: {e.Message}");
                return 1;
            }
            totalFiles += ok;
            totalBytes += bytes;
            Console.WriteLine($"# {asm}: {ok} files, {bytes / 1024} KB, skipped {skipped}, failed {failed}");
            summaries.Add(
                $"{{\"assembly\":\"{asm}\",\"files\":{ok},\"bytes\":{bytes},\"skipped\":{skipped},\"failed\":{failed},\"sha256\":\"{Sha256File(dll)}\"}}");
            if (budget > 0 && totalBytes > budget)
            {
                Console.Error.WriteLine($"api-probe: dump is already {totalBytes} bytes and --budget is {budget}");
                return 1;
            }
        }
        Console.WriteLine($"# summary {string.Join(" ", summaries)}");
        Console.WriteLine($"# total {totalFiles} files, {totalBytes / 1048576} MB");
        return 0;
    }

    static string Sha256File(string path)
    {
        using var sha = System.Security.Cryptography.SHA256.Create();
        using var fs = File.OpenRead(path);
        return Convert.ToHexString(sha.ComputeHash(fs)).ToLowerInvariant();
    }

    static List<string> RunOne(string dll, string managed, string action, string target, string member, int offset, int limit)
    {
        var pe = new PEFile(dll);
        var resolver = new UniversalAssemblyResolver(dll, false, pe.Metadata.DetectTargetFrameworkId());
        resolver.AddSearchDirectory(managed);
        var dc = new CSharpDecompiler(pe, resolver, new DecompilerSettings());
        return action switch
        {
            "search" => Search(dll, dc, target, offset, limit),
            "members" => Members(dll, dc, target),
            "decompile" => Decompile(dll, dc, target, member),
            "il" => Il(dll, pe, dc, target, member),
            "strings" => Strings(dll, target, offset, limit),
            _ => new List<string> { $"// unknown action '{action}'" },
        };
    }

    static ITypeDefinition FindType(CSharpDecompiler dc, string name)
    {
        if (name == null) return null;
        var types = dc.TypeSystem.MainModule.TypeDefinitions.ToList();
        return types.FirstOrDefault(t => t.FullName == name)
            ?? types.FirstOrDefault(t => t.Name == name)
            ?? types.FirstOrDefault(t => t.FullName.EndsWith("." + name));
    }

    static string KindName(SymbolKind k) => k switch
    {
        SymbolKind.Field => "field",
        SymbolKind.Method => "method",
        SymbolKind.Property => "property",
        SymbolKind.Event => "event",
        SymbolKind.Constructor => "ctor",
        _ => k.ToString().ToLowerInvariant()
    };

    // Adapted from escape-from-duckov-mod@057c3df.
    static string TypeName(IType type)
    {
        if (type is ByReferenceType byRef) return "ref " + TypeName(byRef.ElementType);
        if (type is ArrayType array) return TypeName(array.ElementType) + "[" + new string(',', array.Dimensions - 1) + "]";
        if (type is PointerType pointer) return TypeName(pointer.ElementType) + "*";
        if (type.TypeArguments.Count == 0) return type.FullName;
        var outer = type.DeclaringType;
        var name = outer == null ? type.FullName : TypeName(outer) + "." + type.Name;
        var args = type.TypeArguments.Skip(outer?.TypeParameterCount ?? 0).Select(TypeName).ToList();
        return args.Count == 0 ? name : name + "<" + string.Join(", ", args) + ">";
    }

    static string ParameterSig(IParameter parameter)
    {
        var modifier = parameter.ReferenceKind switch
        {
            ReferenceKind.Ref => "ref ",
            ReferenceKind.Out => "out ",
            ReferenceKind.In => "in ",
            ReferenceKind.RefReadOnly => "ref readonly ",
            _ => parameter.IsParams ? "params " : ""
        };
        var type = parameter.Type is ByReferenceType byRef ? byRef.ElementType : parameter.Type;
        return modifier + TypeName(type) + " " + parameter.Name;
    }

    static string DeclaringName(ITypeDefinition type)
    {
        if (type.TypeParameterCount == 0) return type.FullName;
        var outer = type.DeclaringTypeDefinition;
        var name = outer == null ? type.FullName : DeclaringName(outer) + "." + type.Name;
        var parameters = type.TypeParameters.Skip(outer?.TypeParameterCount ?? 0).Select(t => t.Name);
        return parameters.Any() ? name + "<" + string.Join(", ", parameters) + ">" : name;
    }

    static string Sig(IMember m)
    {
        var kind = KindName(m.SymbolKind).ToUpperInvariant();
        var name = DeclaringName(m.DeclaringTypeDefinition) + "." + m.Name;
        var result = TypeName(m.ReturnType);
        if (m is IMethod meth)
        {
            if (meth.TypeParameters.Count > 0)
                name += "<" + string.Join(", ", meth.TypeParameters.Select(t => t.Name)) + ">";
            name += "(" + string.Join(", ", meth.Parameters.Select(ParameterSig)) + ")";
        }
        else if (m is IProperty prop)
        {
            if (prop.IsIndexer) name += "[" + string.Join(", ", prop.Parameters.Select(ParameterSig)) + "]";
            var get = prop.CanGet ? "get; " : "";
            var set = !prop.CanSet ? "" : prop.Setter.IsInitOnly ? "init; " : "set; ";
            name += " { " + get + set + "}";
        }
        return $"{kind} {result} {name}";
    }

    // Look up members by name first. Map accessor names back to properties and events
    // because ITypeDefinition.Methods omits their accessors.
    static List<IMember> ResolveMembers(ITypeDefinition type, string name)
    {
        var direct = type.Members.Where(m => m.Name == name).Cast<IMember>().ToList();
        if (direct.Count > 0) return direct;
        if (name != null && (name.StartsWith("get_") || name.StartsWith("set_")))
        {
            var prop = name.Substring(4);
            var props = type.Properties.Where(p => p.Name == prop).Cast<IMember>().ToList();
            if (props.Count > 0) return props;
        }
        if (name != null && (name.StartsWith("add_") || name.StartsWith("remove_")))
        {
            var ev = name.Substring(name.StartsWith("add_") ? 4 : 7);
            var evs = type.Events.Where(e => e.Name == ev).Cast<IMember>().ToList();
            if (evs.Count > 0) return evs;
        }
        return new List<IMember>();
    }

    // IL lookup requires the method handle of the corresponding accessor.
    static List<IMethod> ResolveMethods(ITypeDefinition type, string name)
    {
        var direct = type.Methods.Where(m => m.Name == name).ToList();
        if (direct.Count > 0) return direct;
        if (name != null && (name.StartsWith("get_") || name.StartsWith("set_")))
        {
            var prop = name.Substring(4);
            foreach (var p in type.Properties.Where(p => p.Name == prop))
            {
                var acc = name.StartsWith("get_") ? p.Getter : p.Setter;
                if (acc != null) direct.Add(acc);
            }
        }
        return direct;
    }

    static bool Visible(string dll, IEntity entity)
    {
        if (Path.GetFileName(dll) != "TerrariaModder.Core.dll") return true;
        for (; entity != null; entity = entity.DeclaringTypeDefinition)
            if (entity.Accessibility != Accessibility.Public) return false;
        return true;
    }

    static List<string> Search(string dll, CSharpDecompiler dc, string target, int offset, int limit)
    {
        var t = target ?? "";
        var hits = new List<string>();
        foreach (var type in dc.TypeSystem.MainModule.TypeDefinitions)
        {
            if (!Visible(dll, type)) continue;
            if (type.FullName.IndexOf(t, StringComparison.OrdinalIgnoreCase) >= 0) hits.Add($"TYPE  {type.FullName}");
            foreach (var m in type.Members)
                if (Visible(dll, m) && m.Name.IndexOf(t, StringComparison.OrdinalIgnoreCase) >= 0)
                    hits.Add("  " + Sig(m));
        }
        if (hits.Count == 0) return new List<string>();
        var page = hits.Skip(offset).Take(limit).ToList();
        var outp = new List<string> { $"## {Path.GetFileName(dll)} - search '{target}'  ({hits.Count} match(es))" };
        outp.AddRange(page);
        int last = offset + page.Count;
        if (last < hits.Count)
            outp.Add($"... (showing {offset + 1}-{last} of {hits.Count}; refine --target, or use --offset {last} for the next page)");
        return outp;
    }

    static List<string> Members(string dll, CSharpDecompiler dc, string target)
    {
        var type = FindType(dc, target);
        if (type == null || !Visible(dll, type)) return new List<string>();
        var outp = new List<string> { $"## {Path.GetFileName(dll)} - members of {type.FullName}" };
        var bases = type.DirectBaseTypes.Where(b => b.Kind != TypeKind.Unknown).Select(TypeName);
        outp.Add($"  base: {string.Join(", ", bases)}");
        outp.AddRange(type.Members.Where(m => Visible(dll, m)).Select(Sig).Select(s => "  " + s));
        return outp;
    }

    static List<string> Decompile(string dll, CSharpDecompiler dc, string target, string member)
    {
        var type = FindType(dc, target);
        if (type == null) return new List<string>();
        var outp = new List<string> { $"## {Path.GetFileName(dll)} - decompile {type.FullName}{(member != null ? "." + member : "")}" };
        if (member != null)
        {
            var ms = ResolveMembers(type, member);
            if (ms.Count == 0) return new List<string>();
            outp.AddRange(ms.Select(m => dc.DecompileAsString(m.MetadataToken)));
        }
        else outp.Add(dc.DecompileTypeAsString(type.FullTypeName));
        return outp;
    }

    static List<string> Il(string dll, PEFile pe, CSharpDecompiler dc, string target, string member)
    {
        var type = FindType(dc, target);
        if (type == null) return new List<string>();
        var sw = new StringWriter();
        var dis = new ReflectionDisassembler(new PlainTextOutput(sw), CancellationToken.None);
        if (member != null)
        {
            var ms = ResolveMethods(type, member);
            if (ms.Count == 0) return new List<string>();
            foreach (var m in ms) dis.DisassembleMethod(pe, (MethodDefinitionHandle)m.MetadataToken);
        }
        else dis.DisassembleType(pe, (TypeDefinitionHandle)type.MetadataToken);
        var outp = new List<string> { $"## {Path.GetFileName(dll)} - IL {type.FullName}{(member != null ? "." + member : "")}" };
        outp.AddRange(sw.ToString().Split('\n'));
        return outp;
    }

    static List<string> Strings(string dll, string target, int offset, int limit)
    {
        var bytes = File.ReadAllBytes(dll);
        var hits = new List<string>();
        var cur = new StringBuilder();
        var flush = new Action(() =>
        {
            if (cur.Length >= 4)
            {
                var s = cur.ToString();
                if (target == null || s.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0) hits.Add(s);
            }
            cur.Clear();
        });
        foreach (var b in bytes)
        {
            if (b >= 32 && b < 127) cur.Append((char)b);
            else flush();
        }
        flush();

        // Scan UTF-16LE in a second pass to find string literals in the #US heap.
        // The ASCII scan stops at each zero byte between letters in UTF-16LE.
        // It can find UTF-8 metadata names such as get_PortraitPath and has_pck
        // while missing a literal such as DUPLICATE_ID in the same assembly.
        // Keep both passes so string searches cover metadata and user strings.
        // Check both byte alignments when scanning the raw binary.
        cur.Clear();
        var seen = new HashSet<string>(hits, StringComparer.Ordinal);
        for (var i = 0; i + 1 < bytes.Length; i += 2)
        {
            var lo = bytes[i];
            var hi = bytes[i + 1];
            if (hi == 0 && lo >= 32 && lo < 127) cur.Append((char)lo);
            else
            {
                if (cur.Length >= 4)
                {
                    var s = cur.ToString();
                    if ((target == null || s.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0) && seen.Add(s))
                        hits.Add(s);
                }
                cur.Clear();
                i--; // Retry from the next byte to recover alignment.
            }
        }
        if (cur.Length >= 4)
        {
            var tail = cur.ToString();
            if ((target == null || tail.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0) && seen.Add(tail))
                hits.Add(tail);
        }

        if (hits.Count == 0) return new List<string>();
        var page = hits.Skip(offset).Take(limit).ToList();
        var outp = new List<string> { $"## {Path.GetFileName(dll)} - strings '{target}'  ({hits.Count} string(s))" };
        outp.AddRange(page);
        int last = offset + page.Count;
        if (last < hits.Count)
            outp.Add($"... (showing {offset + 1}-{last} of {hits.Count}; refine --target, or use --offset {last} for the next page)");
        return outp;
    }
}
