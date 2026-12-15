namespace TmlKit.Bridge {
    public static class DevBridge {
        public static void Log(string text) => System.Console.WriteLine("LAB_LINK " + text);
    }
}
namespace LabTick {
    using System;
    using System.IO;
    using System.Linq;
    using System.Text.Json;
    using Terraria;
    using Terraria.ModLoader;
    using TmlKit.Bridge;
    public sealed class LabTick: Mod {}
    public sealed class LabTickSystem : ModSystem {
        public static int Updates, WorldUpdates, PumpCount, Sequence;
        public static bool Ready;
        static int Checkpoint;
        public override void SaveWorldData(Terraria.ModLoader.IO.TagCompound tag) => tag["checkpoint"]=Checkpoint;
        public override void LoadWorldData(Terraria.ModLoader.IO.TagCompound tag) => Checkpoint=tag.GetInt("checkpoint");
        public override void OnWorldUnload() {
            if(Ready && !string.IsNullOrEmpty(root))File.WriteAllText(Path.Combine(root,"unloaded.txt"),id);
        }
        static string root,id;
        public override void Load() {
            root=Environment.GetEnvironmentVariable("TERRA_PROBE_ROOT");
            id=Environment.GetEnvironmentVariable("TERRA_PROBE_RUN");
            if (!Main.dedServ || string.IsNullOrEmpty(root) || string.IsNullOrEmpty(id)) return;
            if(Path.GetFullPath(Program.SavePath)!=root ||
               Path.GetFullPath(Terraria.ModLoader.ModLoader.ModPath)!=Path.Combine(root,"Mods"))
                throw new Exception("Wrong save path");
            Main.OnTickForThirdPartySoftwareOnly += Pump;
        }
        public override void Unload() { Main.OnTickForThirdPartySoftwareOnly -= Pump; }
        public override void PostWorldLoad() { Ready=true; }
        public override void PostUpdateWorld(){WorldUpdates++;}
        public override void PostUpdateEverything(){Updates++;}
        static void Pump() {
            PumpCount++;
            if(HeadlessLink.Installed) HeadlessLink.KeepAlive();
            if(Main.gameMenu || !Ready) return;
            string request=Path.Combine(root,"cmd"+Sequence+".txt");
            if(!File.Exists(request)) return;
            string cmd=File.ReadAllText(request).Trim();
            if (cmd=="start") {
                if(Main.player.Any(p=>p!=null && p.active)) throw new Exception("player active");
                if(!HeadlessLink.TryInstall())throw new Exception(HeadlessLink.LastError);
            }
            else if (cmd=="stop") HeadlessLink.Uninstall();
            else if (cmd=="save-exit") Checkpoint++;
            else if (cmd!="observe")throw new Exception("bad command");
            var state=new {run=id,sequence=Sequence,command=cmd,checkpoint=Checkpoint,pumps=PumpCount,updates=Updates,worldUpdates=WorldUpdates,world=Main.worldName,
                file=Main.ActiveWorldFileData.Path,link=HeadlessLink.Installed,players=Main.player.Count(p=>p!=null && p.active),
                time=Main.time,server=Main.dedServ,mode=Main.netMode,worldReady=Ready,loaded=Terraria.ModLoader.ModLoader.Mods.Select(m=>m.Name).ToArray()};
            string result=JsonSerializer.Serialize(state);
            string target=Path.Combine(root,"result"+Sequence+".json");
            File.WriteAllText(target+".tmp",result);
            File.Move(target+".tmp",target);
            Console.WriteLine("LAB_RESULT "+result);
            Sequence++;
            if(cmd=="save-exit") {
                Netplay.SaveOnServerExit=true;
                Netplay.Disconnect=true;
            }
        }
    }
}
