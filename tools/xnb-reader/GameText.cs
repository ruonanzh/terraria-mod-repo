using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Text.Encodings.Web;
using System.Text.Json;

internal static class GameText
{
    // Only read embedded language files. Never execute game code.
    public static void Read(string assembly, string[] requests)
    {
        const string prefix = "Terraria.Localization.Content.";
        using var pe = new PEReader(File.OpenRead(assembly));
        var md = pe.GetMetadataReader();
        var data = pe.GetSectionData(pe.PEHeaders.CorHeader.ResourcesDirectory.RelativeVirtualAddress);
        var options = new JsonDocumentOptions { AllowTrailingCommas = true, CommentHandling = JsonCommentHandling.Skip };
        var available = new SortedSet<string>(StringComparer.Ordinal);
        var tables = new Dictionary<string, Dictionary<string, string>>();
        foreach (var handle in md.ManifestResources)
        {
            var res = md.GetManifestResource(handle);
            var name = md.GetString(res.Name);
            if (!name.StartsWith(prefix, StringComparison.Ordinal) || !name.EndsWith(".json", StringComparison.Ordinal)) continue;
            var locale = name[prefix.Length..].Split('.')[0];
            available.Add(locale);
            // Resource Packs can use a language prefix, e.g. en-US.Items.json.
            if (locale != "en-US" && !requests.Any(r => r.StartsWith(locale, StringComparison.OrdinalIgnoreCase))) continue;
            if (!tables.TryGetValue(locale, out var table)) tables[locale] = table = new();
            var reader = data.GetReader((int)res.Offset, data.Length - (int)res.Offset);
            using var lang = JsonDocument.Parse(reader.ReadUTF8(reader.ReadInt32()).TrimStart('\ufeff'), options);
            foreach (var group in lang.RootElement.EnumerateObject())
                foreach (var entry in group.Value.EnumerateObject())
                    table[group.Name + "." + entry.Name] = entry.Value.GetString();
        }
        JsonSerializer.Serialize(Console.OpenStandardOutput(), new { available, tables },
            new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
    }
}
