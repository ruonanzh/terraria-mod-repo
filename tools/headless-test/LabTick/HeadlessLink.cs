using System;
using Terraria;
using Terraria.Net;
using Terraria.Net.Sockets;

namespace TmlKit.Bridge
{
	// Dedicated server update gate in tModLoader 1.4.4.9:
	//   Main.DedServ_PostModLoad: IL_0dbe ldsfld Netplay::HasClients
	//                             IL_0dc3 brfalse.s skips Game.Update
	// With no clients, the server skips world ticks and per-frame hooks.
	// Netplay.UpdateConnectedClients counts connected RemoteClient entries.
	// RemoteClient.IsConnected() checks Socket != null && Socket.IsConnected().
	// A simulated socket in one slot lets Main.Update run without a window,
	// GPU or separate client process.
	public static class HeadlessLink
	{
		const int Slot = 254;
		static FakeSocket _sock;

		public static bool Installed { get; private set; }
		/// <summary>Keep the link disabled across repeated installation attempts by Pump.</summary>
		public static bool Disabled;
		public static string LastError { get; private set; }

		public static bool TryInstall()
		{
			if (!Main.dedServ) return false;
			if (Disabled) return false;
			if (Installed) return true;
			try {
				if (Netplay.Clients == null || Netplay.Clients.Length <= Slot) {
					LastError = "Netplay.Clients not ready";
					return false;
				}
				RemoteClient rc = Netplay.Clients[Slot];
				if (rc == null) { rc = new RemoteClient(); Netplay.Clients[Slot] = rc; }
				if (rc.Socket is FakeSocket) { Installed = true; return true; }

				_sock = new FakeSocket();
				rc.Socket = _sock;
				rc.Id = Slot;
				rc.IsActive = true;
				rc.State = 0;
				rc.TimeOutTimer = 0;
				Installed = true;
				DevBridge.Log("headless link installed at slot " + Slot + " -> HasClients should now be true");
				return true;
			}
			catch (Exception e) {
				LastError = e.GetType().Name + ": " + e.Message;
				DevBridge.Log("headless link FAILED: " + LastError);
				return false;
			}
		}

		/// <summary>Remove the simulated connection before a real client joins to avoid disconnecting it.</summary>
		public static void Uninstall()
		{
			Disabled = true;   // Disable retries before cleanup.
			if (!Installed || Netplay.Clients == null) { Installed = false; return; }
			try {
				RemoteClient rc = Netplay.Clients[Slot];
				if (rc != null && rc.Socket is FakeSocket) { rc.Socket = null; rc.IsActive = false; }
			} catch { }
			Installed = false;
			Disabled = true;
			DevBridge.Log("headless link removed (slot " + Slot + ")");
		}

		public static void KeepAlive()
		{
			if (!Installed || Netplay.Clients == null) return;
			try {
				RemoteClient rc = Netplay.Clients[Slot];
				if (rc == null || !(rc.Socket is FakeSocket)) { Installed = false; return; }
				rc.IsActive = true;
				rc.TimeOutTimer = 0;
				rc.PendingTerminationApproved = false;
			}
			catch { }
		}
	}

	sealed class FakeSocket : ISocket
	{
		public bool Connected = true;
		static readonly RemoteAddress _addr = new FakeAddress();

		public void Close() { Connected = false; }
		public bool IsConnected() { return Connected; }
		public void Connect(RemoteAddress address) { Connected = true; }
		public bool IsDataAvailable() { return false; }
		public void SendQueuedPackets() { }
		public void StopListening() { }
		public bool StartListening(SocketConnectionAccepted callback) { return false; }
		public RemoteAddress GetRemoteAddress() { return _addr; }

		public void AsyncSend(byte[] data, int offset, int size, SocketSendCallback callback, object state)
		{
			// Acknowledge each send immediately to keep the send window open.
			if (callback != null) { try { callback(state); } catch { } }
		}

		public void AsyncReceive(byte[] data, int offset, int size, SocketReceiveCallback callback, object state)
		{
			// Never deliver packets. The simulated client never joins the world.
		}
	}

	sealed class FakeAddress : RemoteAddress
	{
		public override string GetIdentifier() { return "127.0.0.1:0"; }
		public override string GetFriendlyName() { return "tmlkit-headless"; }
		public override bool IsLocalHost() { return true; }
	}
}
