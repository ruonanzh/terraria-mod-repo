using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using System.Text.Json;
using System.Text.RegularExpressions;

internal sealed class LocalizationChecks
{
    // GameCulture.KnownCultures in tModLoader 2026.10.3.1. Culture tokens are case-sensitive.
    static readonly HashSet<string> Cultures = new() {
        "en-US", "de-DE", "it-IT", "fr-FR", "es-ES", "ru-RU", "zh-Hans", "pt-BR", "pl-PL"
    };
    readonly string modPrefix;
    readonly Dictionary<string, Dictionary<string, (string Path, string Signature)>> locales = new();
    readonly Dictionary<string, string> references = new();
    readonly Dictionary<string, string> displayNames = new();
    readonly HashSet<string> registered = new();
    readonly List<SyntaxTree> sources = new();
    readonly List<(ExpressionSyntax Key, string Method, string At)> calls = new();
    readonly List<string> errors;
    readonly List<string> warnings;

    public LocalizationChecks(string mod, List<string> errors, List<string> warnings)
    {
        modPrefix = $"Mods.{mod}.";
        this.errors = errors;
        this.warnings = warnings;
    }

    // Match LocalizationLoader.TryGetCultureAndPrefixFromPath for both
    // en-US_Mods.Example.hjson and en-US/Mods.Example.hjson.
    static (string Culture, string Prefix) ParsePath(string path)
    {
        string culture = null;
        foreach (var part in Path.ChangeExtension(path, null).Split('/'))
        {
            var tokens = part.Split('_');
            for (int i = 0; i < tokens.Length; i++)
            {
                if (Cultures.Contains(tokens[i])) culture = tokens[i];
                else if (culture != null) return (culture, string.Join("_", tokens.Skip(i)));
            }
        }
        return (culture, "");
    }

    public void Read(string path, string text)
    {
        var (culture, prefix) = ParsePath(path);
        var localization = path.Split('/').Contains("Localization", StringComparer.OrdinalIgnoreCase);
        var languageFile = Regex.IsMatch(path, @"^[a-z]{2}[-_][A-Za-z]{2,4}(_|\.hjson$)");
        if (culture == null && (localization || languageFile))
        {
            errors.Add($"{path} invalid localization filename. Use a supported culture such as en-US.hjson or zh-Hans.hjson.");
            return;
        }
        try
        {
            var parsed = Hjson.HjsonValue.Parse(text);
            using var doc = JsonDocument.Parse(parsed.ToString());
            if (culture == null) return; // Unrelated HJSON cannot supply translations.
            if (!locales.TryGetValue(culture, out var keys))
                locales[culture] = keys = new();
            var prefixPath = prefix.Length == 0 ? "" : prefix + ".";
            string duplicate = null;
            void Flatten(JsonElement node, string key)
            {
                if (node.ValueKind == JsonValueKind.Object)
                {
                    foreach (var child in node.EnumerateObject())
                        Flatten(child.Value, key.Length == 0 ? child.Name : key + "." + child.Name);
                    return;
                }
                if (node.ValueKind == JsonValueKind.Array)
                {
                    int i = 0;
                    foreach (var child in node.EnumerateArray()) Flatten(child, key + "." + i++);
                    return;
                }
                if (node.ValueKind != JsonValueKind.String) return;
                key = key.Replace(".$parentVal", "");
                if (prefixPath.Length > 0 && key.StartsWith(prefixPath, StringComparison.Ordinal))
                    duplicate ??= prefixPath + key;
                keys[prefixPath + key] = (path, string.Join(",", Regex.Matches(node.GetString(), @"(?<!\{)\{(\d+)(?:[,}:])")
                    .Select(m => m.Groups[1].Value).Order(StringComparer.Ordinal)));
            }
            Flatten(doc.RootElement, "");
            if (duplicate != null)
                errors.Add($"{path} duplicate localization prefix {prefix} in {duplicate}. Include the prefix only once.");
        }
        catch (Exception e)
        {
            (culture != null ? errors : warnings).Add($"{path} HJSON: {e.Message}");
        }
    }

    public void Content(ClassDeclarationSyntax cls, string type, string at)
    {
        if (type is not ("ModItem" or "ModBuff") || cls.TypeParameterList != null ||
            cls.Modifiers.Any(SyntaxKind.AbstractKeyword) || cls.Modifiers.Any(SyntaxKind.PartialKeyword) ||
            cls.Members.OfType<PropertyDeclarationSyntax>().Any(p =>
                p.Identifier.ValueText is "Name" or "LocalizationCategory" or "DisplayName") ||
            cls.Members.OfType<MethodDeclarationSyntax>().Any(m => m.Identifier.ValueText == "IsLoadingEnabled")) return;

        var category = type == "ModItem" ? "Items" : "Buffs";
        var stem = $"{modPrefix}{category}.{cls.Identifier.ValueText}.";
        displayNames[stem + "DisplayName"] = at;
        // tModLoader supplies default names and empty item tooltips.
        registered.Add(stem + "DisplayName");
        if (type == "ModItem") registered.Add(stem + "Tooltip");
    }

    public void AddSource(SyntaxTree tree) => sources.Add(tree);

    public void Call(MemberAccessExpressionSyntax expr, InvocationExpressionSyntax call, string at)
    {
        var method = expr.Name.Identifier.ValueText;
        if (method is not ("GetText" or "GetTextValue" or "GetTextValueWith" or "GetOrRegister" or "Exists" or "GetLocalization"))
            return;
        var receiver = expr.Expression.ToString();
        if (method == "GetLocalization" ? receiver != "Mod" :
            receiver is not ("Language" or "Terraria.Localization.Language" or "global::Terraria.Localization.Language")) return;
        var arg = call.ArgumentList.Arguments.FirstOrDefault();
        if (arg != null && (arg.NameColon == null || arg.NameColon.Name.Identifier.ValueText == "key"))
            calls.Add((arg.Expression, method, at));
    }

    void ResolveCalls()
    {
        // Only bind nonliteral expressions. No mod assembly is built, loaded or executed.
        CSharpCompilation compilation = null;
        string Constant(ExpressionSyntax expr)
        {
            if (expr is LiteralExpressionSyntax literal) return literal.Token.Value as string;
            compilation ??= CSharpCompilation.Create("LocalizationKeys", sources,
                new[] { MetadataReference.CreateFromFile(typeof(object).Assembly.Location) });
            return compilation.GetSemanticModel(expr.SyntaxTree).GetConstantValue(expr).Value as string;
        }
        foreach (var (expression, method, at) in calls)
        {
            var key = Constant(expression);
            if (key == null) continue;
            if (method == "GetLocalization") registered.Add(modPrefix + key);
            else if (!key.StartsWith(modPrefix, StringComparison.Ordinal)) continue;
            else if (method is "GetOrRegister" or "Exists") registered.Add(key);
            else references.TryAdd(key, at);
        }
    }

    public void Finish()
    {
        ResolveCalls();
        var keys = locales.Values.SelectMany(table => table.Keys).ToHashSet();
        foreach (var (key, at) in references)
            if (!keys.Contains(key) && !registered.Contains(key))
                errors.Add($"{at} missing localization key {key}");
        if (errors.Count != 0) return;
        foreach (var (key, at) in displayNames)
            if (!keys.Contains(key)) warnings.Add($"{at} missing display name {key}");
        if (!locales.TryGetValue("en-US", out var english)) return;
        locales.TryGetValue("zh-Hans", out var chinese);
        foreach (var (key, source) in english)
        {
            if (chinese == null || !chinese.TryGetValue(key, out var target))
                warnings.Add($"{source.Path} zh-Hans missing key {key}. Using en-US fallback.");
            else if (source.Signature != target.Signature)
                warnings.Add($"{target.Path} placeholder mismatch {key}");
        }
    }
}
