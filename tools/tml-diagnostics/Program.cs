using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using System.Text.Json;
using System.Text.RegularExpressions;

// Only parse text. No project build, analyzers or mod assemblies are involved.
var root = args[0];
var mod = Path.GetFileName(root);
var files = JsonSerializer.Deserialize<string[]>(File.ReadAllText("files.json"));
var warnings = new List<string>();
var errors = new List<string>();
var locales = new Dictionary<string, Dictionary<string,string>>();
var textures = files.Where(f => Regex.IsMatch(f, @"\.(png|rawimg|xnb)$", RegexOptions.IgnoreCase))
    .Select(f => mod + "/" + f[..f.LastIndexOf('.')]).ToHashSet();

void Texture(string key, string at)
{
    if (key.EndsWith(".png", StringComparison.OrdinalIgnoreCase))
        warnings.Add($"{at} omit .png from texture key {key[..^4]}");
    else if (key.StartsWith(mod + "/", StringComparison.Ordinal) && !textures.Contains(key))
        warnings.Add($"{at} {(textures.Contains(key, StringComparer.OrdinalIgnoreCase) ? "texture case mismatch" : "missing texture")} {key}");
}

void Flatten(JsonElement node, string prefix, Dictionary<string,string> keys)
{
    if (node.ValueKind == JsonValueKind.Object)
        foreach (var child in node.EnumerateObject())
            Flatten(child.Value, prefix.Length == 0 ? child.Name : prefix + "." + child.Name, keys);
    if (node.ValueKind == JsonValueKind.String)
        keys[prefix] = string.Join(",", Regex.Matches(node.GetString(), @"(?<!\{)\{(\d+)(?:[,}:])")
            .Select(m => m.Groups[1].Value).Order());
}

foreach (var path in files)
{
    string At(SyntaxNode node) => $"{path}:{node.GetLocation().GetLineSpan().StartLinePosition.Line + 1}";
    if (path.EndsWith(".hjson", StringComparison.OrdinalIgnoreCase))
    {
        try
        {
            var parsed = Hjson.HjsonValue.Parse(File.ReadAllText(Path.Combine(root, path)));
            using var doc = JsonDocument.Parse(parsed.ToString());
            var keys = new Dictionary<string,string>();
            Flatten(doc.RootElement, "", keys);
            locales[path] = keys;
        }
        catch (Exception e)
        {
            var localized = Regex.IsMatch(path, @"(^|/)[a-z]{2}-[A-Za-z]{2,4}([_/]|\.hjson$)");
            (localized ? errors : warnings).Add($"{path} HJSON: {e.Message}");
        }
        continue;
    }
    if (!path.EndsWith(".cs", StringComparison.OrdinalIgnoreCase)) continue;
    var tree = CSharpSyntaxTree.ParseText(File.ReadAllText(Path.Combine(root, path))).GetRoot();
    foreach (var cls in tree.DescendantNodes().OfType<ClassDeclarationSyntax>())
    {
        if (cls.BaseList?.Types.FirstOrDefault()?.Type.ToString().Split('.').Last() != "ModItem") continue;
        var props = cls.Members.OfType<PropertyDeclarationSyntax>();
        var texture = props.FirstOrDefault(p => p.Identifier.ValueText == "Texture");
        if (texture != null)
        {
            if (texture.ExpressionBody?.Expression is LiteralExpressionSyntax literal)
                Texture(literal.Token.ValueText, At(texture));
            continue;
        }
        if (cls.AttributeLists.Count > 0 || cls.TypeParameterList != null ||
            cls.Modifiers.Any(SyntaxKind.AbstractKeyword) || cls.Modifiers.Any(SyntaxKind.PartialKeyword) ||
            cls.Parent is ClassDeclarationSyntax || props.Any(p => p.Identifier.ValueText == "Name") ||
            cls.Members.OfType<MethodDeclarationSyntax>().Any(m => m.Identifier.ValueText == "IsLoadingEnabled")) continue;
        var ns = string.Join("/", cls.Ancestors().OfType<BaseNamespaceDeclarationSyntax>()
            .Reverse().Select(n => n.Name.ToString().Replace('.', '/')));
        Texture(ns + "/" + cls.Identifier.ValueText, At(cls));
    }
    foreach (var call in tree.DescendantNodes().OfType<InvocationExpressionSyntax>())
    {
        if (call.Expression is not MemberAccessExpressionSyntax expr) continue;
        if (expr.Name.Identifier.ValueText == "SetDefault" && expr.Expression.ToString() is "DisplayName" or "Tooltip")
            warnings.Add($"{At(call)} legacy SetDefault call");
        if (expr.Name.Identifier.ValueText == "Request" && expr.Expression.ToString().EndsWith("ModContent") &&
            call.ArgumentList.Arguments.FirstOrDefault()?.Expression is LiteralExpressionSyntax literal)
            Texture(literal.Token.ValueText, At(call));
    }
}
foreach (var (path, keys) in locales)
{
    if (!path.Contains("en-US") || !locales.TryGetValue(path.Replace("en-US", "zh-Hans"), out var zh)) continue;
    foreach (var (key, signature) in keys)
    {
        var target = path.Replace("en-US", "zh-Hans");
        if (!zh.TryGetValue(key, out var value)) warnings.Add($"{target} missing key {key}");
        else if (value != signature) warnings.Add($"{target} placeholder mismatch {key}");
    }
}
Console.WriteLine(JsonSerializer.Serialize(new { warnings, errors }));
