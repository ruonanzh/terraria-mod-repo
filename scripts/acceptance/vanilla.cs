using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Collections;
using System.Text;
using System.Collections.Generic;

// Run under .NET Framework x86. No game entry point, graphics, save or Steam initialization.
class VanillaProbe
{
    static Assembly game;
    static Dictionary<string,Assembly> dependencies = new Dictionary<string,Assembly>();
    static Assembly Resolve(object sender, ResolveEventArgs args)
    {
        string name = new AssemblyName(args.Name).Name;
        if (dependencies.ContainsKey(name)) return dependencies[name];
        string resource = game.GetManifestResourceNames().FirstOrDefault(r => r.EndsWith("." + name + ".dll", StringComparison.OrdinalIgnoreCase));
        if (resource == null) return null;
        using(var stream = game.GetManifestResourceStream(resource))
        using(var bytes = new MemoryStream()) {
            stream.CopyTo(bytes);
            return dependencies[name] = Assembly.Load(bytes.ToArray());
        }
    }
    static object Prop(object target, string key) {
        return target.GetType().GetProperty(key).GetValue(target, null);
    }
    static object[] Members(object target, string key) {
        return ((IEnumerable)Prop(target,key)).Cast<object>().ToArray();
    }
    static int Main(string[] args) {
        try { Probe(args[0]); return 0; }
        catch(Exception e) { Console.Error.WriteLine(e); return 1; }
    }
    static void Probe(string phase) {
        Console.OutputEncoding = new UTF8Encoding(false);
        game = Assembly.Load(File.ReadAllBytes("Terraria.exe"));
        AppDomain.CurrentDomain.AssemblyResolve += Resolve;
        Type packs = game.GetType("Terraria.IO.ResourcePackList", true);
        Type lang = game.GetType("Terraria.Localization.LanguageManager", true);
        object manager = lang.GetField("Instance").GetValue(null);
        var use = lang.GetMethod("UseSources");
        var set = lang.GetMethod("SetLanguage", new[]{typeof(string)});
        var text = lang.GetMethod("GetTextValue", new[]{typeof(string)});
        object list = packs.GetMethod("FromJson").Invoke(null,new object[]{null,null,Path.GetFullPath("ResourcePacks")});
        var all = Members(list, "AllPacks");
        Console.WriteLine("list\t" + phase + "\t" + all.Length + "\t" + (all.Length==1 ? Prop(all[0],"Name") : ""));
        if (all.Length != (phase=="installed" ? 1 : 0)) throw new Exception("Unexpected pack count");
        foreach (bool active in all.Length==0 ? new[]{false} : new[]{false,true,false,true,false}) {
            foreach (object pack in all) pack.GetType().GetProperty("IsEnabled").SetValue(pack,active,null);
            var enabled = Members(list,"EnabledPacks");
            if(enabled.Length != (active?1:0)) throw new Exception("Unexpected enabled count");
            var sources = (IList)Activator.CreateInstance(use.GetParameters()[0].ParameterType);
            foreach (object pack in enabled) sources.Add(pack.GetType().GetMethod("GetContentSource").Invoke(pack,null));
            set.Invoke(manager,new object[]{"zh-Hans"});
            use.Invoke(manager,new object[]{sources});
            foreach(string culture in new[]{"zh-Hans","en-US"}) {
                set.Invoke(manager,new object[]{culture});
                var dictionary = (IDictionary)lang.GetField("_localizedTexts", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(manager);
                var values = new SortedDictionary<string,string>(StringComparer.Ordinal);
                foreach (string key in dictionary.Keys) {
                    string value = (string)text.Invoke(manager,new object[]{key});
                    values[key] = value;
                }
                string target = values["UI.ResourcePacks"];
                values.Remove("UI.ResourcePacks");
                using (var bytes = new MemoryStream())
                using (var writer = new BinaryWriter(bytes))
                using (var digest = System.Security.Cryptography.SHA256.Create()) {
                    foreach (var pair in values) {
                        writer.Write(pair.Key);
                        writer.Write(pair.Value ?? "");
                    }
                    writer.Flush();
                    Console.WriteLine("others\t" + culture + "\t" + values.Count + "\t" + BitConverter.ToString(digest.ComputeHash(bytes.ToArray())).Replace("-",""));
                }
                Console.WriteLine(String.Join("\t",new[]{phase,active?"on":"off",culture,
                    target,
                    (string)text.Invoke(manager,new object[]{"UI.Workshop"})}));
            }
        }
    }
}
