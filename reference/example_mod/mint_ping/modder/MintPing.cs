using System;
using Terraria;
using Terraria.ID;
using TerrariaModder.Core;
using TerrariaModder.Core.Events;
using TerrariaModder.Core.Logging;
using TerrariaModder.Core.UI;

namespace MintPing
{
    // Client-only readout. No save hooks, files, network, or custom items.
    public sealed class Mod : ModBase, IModLifecycle
    {
        private ILogger log;
        private int visits;
        private bool inWorld;
        private int lastDirt = -1;
        private string label;

        public override void Initialize(ModContext context)
        {
            log = context.Logger;
            FrameEvents.OnUIOverlay += Draw;
            Ping("Initialize");
        }

        public void OnContentReady(ModContext context) => Ping("OnContentReady");

        public void OnWorldLoad()
        {
            visits++;
            lastDirt = -1;
            inWorld = true;
            Ping("OnWorldLoad");
        }

        private void Draw()
        {
            if (!inWorld || Main.gameMenu || Main.playerInventory) return;
            var player = Main.LocalPlayer;
            if (player == null || !player.active) return;
            int dirt = 0;
            foreach (var item in player.inventory)
                if (item != null && item.type == ItemID.DirtBlock) dirt += item.stack;

            if (dirt != lastDirt)
            {
                lastDirt = dirt;
                label = "Dirt Blocks   " + dirt;
                Ping("HUD dirt=" + dirt);
            }
            const int x = 18, y = 96;
            UIRenderer.DrawRect(x, y, 178, 59, 15, 31, 42, 240);
            UIRenderer.DrawRect(x, y, 4, 59, 87, 236, 190);
            UIRenderer.DrawText("MintPing", x + 14, y + 6, 119, 255, 207);
            UIRenderer.DrawText(label, x + 14, y + 29, 245, 249, 252);
        }

        public void OnWorldUnload()
        {
            inWorld = false;
            Ping("OnWorldUnload");
        }

        public override void Unload()
        {
            FrameEvents.OnUIOverlay -= Draw;
            Ping("Unload");
        }

        private void Ping(string phase)
        {
            string message = $"MINTPING_MAC_{phase} worldLoads={visits}";
            Console.WriteLine(message);
            log.Info(message);
        }
    }
}
