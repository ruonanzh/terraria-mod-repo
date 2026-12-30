using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Text.Json;
using MonoGame.Framework.Utilities;
using System.Text;
class Reader
{
    static (int w, int h, byte[] data) Read(byte[] bytes)
    {
        using var src = new MemoryStream(bytes, false);
        using var header = new BinaryReader(src);
        if (src.Length < 10 || header.ReadUInt32() != 0x77424e58 || header.ReadByte() != 5) throw new InvalidDataException("header");
        byte flags = header.ReadByte();
        const byte profileFlag = 0x01;
        const byte lzxFlag = 0x80;
        if ((flags & ~(profileFlag | lzxFlag)) != 0) throw new InvalidDataException("flags");
        bool compressed = (flags & lzxFlag) != 0;
        if (header.ReadInt32() != bytes.Length) throw new InvalidDataException("truncated");
        int expected = compressed ? header.ReadInt32() : bytes.Length - 10;
        if (expected < 1 || expected > 67108864) throw new InvalidDataException("payload_size");
        using var r = new BinaryReader(compressed ? new LzxDecoderStream(src, expected, bytes.Length - 14) : src);
        if (r.Read7BitEncodedInt() != 1 || r.ReadString().Split(',')[0] != "Microsoft.Xna.Framework.Content.Texture2DReader") throw new InvalidDataException("reader");
        if (r.ReadInt32() != 0 || r.Read7BitEncodedInt() != 0 || r.Read7BitEncodedInt() != 1 || r.ReadInt32() != 0) throw new InvalidDataException("unsupported");
        int w = r.ReadInt32(), h = r.ReadInt32();
        if (w < 1 || h < 1 || (long)w * h > 16777216 || r.ReadInt32() != 1 || r.ReadInt32() != checked(w * h * 4)) throw new InvalidDataException("geometry");
        byte[] rgba = r.ReadBytes(w * h * 4); if (rgba.Length != w * h * 4 || r.BaseStream.ReadByte() != -1) throw new InvalidDataException("body_size");
        return (w, h, rgba);
    }
    static void Catalog(string assembly)
    {
        using var pe = new PEReader(File.OpenRead(assembly));
        var md = pe.GetMetadataReader();
        var data = pe.GetSectionData(pe.PEHeaders.CorHeader.ResourcesDirectory.RelativeVirtualAddress);
        var names = new Dictionary<string, List<string>>();
        string table = null;
        foreach (var handle in md.ManifestResources)
        {
            var res = md.GetManifestResource(handle);
            var key = md.GetString(res.Name);
            bool sizes = key == "Terraria.IO.Data.ResourcePacksDefaultInfo.tsv";
            if (!sizes && !System.Text.RegularExpressions.Regex.IsMatch(key, @"^Terraria\.Localization\.Content\.(en-US|zh-Hans)\.(Items|NPCs|Projectiles)\.json$")) continue;
            var r = data.GetReader((int)res.Offset, data.Length - (int)res.Offset);
            var text = r.ReadUTF8(r.ReadInt32()).TrimStart('\ufeff');
            if (sizes) { table = text; continue; }
            using var lang = JsonDocument.Parse(text, new JsonDocumentOptions { AllowTrailingCommas = true, CommentHandling = JsonCommentHandling.Skip });
            foreach (var section in lang.RootElement.EnumerateObject())
            {
                if (section.Name is not ("ItemName" or "NPCName" or "ProjectileName")) continue;
                foreach (var pair in section.Value.EnumerateObject())
                {
                    var id = section.Name[..^4] + ":" + pair.Name;
                    if (!names.ContainsKey(id)) names[id] = new() { pair.Name };
                    names[id].Add(pair.Value.GetString());
                }
            }
        }
        var aliases = new Dictionary<string, List<string>>();
        foreach (var handle in md.TypeDefinitions)
        {
            var type = md.GetTypeDefinition(handle);
            if (md.GetString(type.Namespace) != "Terraria.ID") continue;
            var n = md.GetString(type.Name);
            if (n is not ("ItemID" or "NPCID" or "ProjectileID")) continue;
            foreach (var fieldHandle in type.GetFields())
            {
                var f = md.GetFieldDefinition(fieldHandle);
                var value = f.GetDefaultValue();
                if (value.IsNil || !names.TryGetValue(n[..^2] + ":" + md.GetString(f.Name), out var labels)) continue;
                var c = md.GetConstant(value);
                var id = md.GetBlobReader(c.Value).ReadConstant(c.TypeCode);
                aliases["Images/" + n[..^2] + "_" + id] = labels;
            }
        }
        Console.WriteLine(JsonSerializer.Serialize(new { table, aliases }));
    }
    // Sound and font readers consume an uncompressed XNB, including its header.
    // In particular the original Death_Text asset is larger than the texture limit.
    static void Expand(string input, string output)
    {
        using var file = File.OpenRead(input);
        using var header = new BinaryReader(file);
        byte[] prefix = header.ReadBytes(6);
        int size = header.ReadInt32(), length = header.ReadInt32();
        if (size != file.Length || length <= 0 || length > int.MaxValue - 10)
            throw new InvalidDataException();
        using var data = new LzxDecoderStream(file, length, size - 14);
        using var writer = new BinaryWriter(File.Create(output));
        prefix[5] &= 0x7f;
        writer.Write(prefix);
        writer.Write(length + 10);
        data.CopyTo(writer.BaseStream);
    }
    static void Main(string[] args)
    {
        Console.InputEncoding = Console.OutputEncoding = new UTF8Encoding(false);
        if (args.Length == 3 && args[0] == "--unpack")
        {
            try { Expand(args[1], args[2]); Console.WriteLine("{\"status\":\"ok\"}"); }
            catch (Exception ex) when (ex is not IOException || ex is EndOfStreamException)
            { Console.WriteLine("{\"status\":\"invalid\"}"); }
            return;
        }
        if (args.Length >= 4 && args[0] == "--sound")
        {
            if (args[1] == "check")
                foreach (string file in args.Skip(3)) Sound.Run(new[] { "--sound", "check", args[2], file });
            else Sound.Run(args);
            return;
        }
        if (args.Length > 0 && args[0] == "--music") { Music.Check(args); return; }
        if (args.Length > 1 && args[0] == "--text") { GameText.Read(args[1], args[2..]); return; }
        if (args.Length > 0) { Catalog(args[0]); return; }
        while (Console.ReadLine() is string path)
        {
            try
            {
                var bytes = File.ReadAllBytes(path);
                var (width, height, rgba) = Read(bytes);
                Console.WriteLine(JsonSerializer.Serialize(new { width, height, rgba, sha256 = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes)).ToLowerInvariant() }));
            }
            catch (Exception e) { Console.WriteLine(JsonSerializer.Serialize(new { error = e is InvalidDataException ? e.Message : "texture_read_failed" })); }
        }
    }
}
namespace Microsoft.Xna.Framework.Content { class ContentLoadException(string message) : Exception(message) { } }
