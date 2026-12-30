using System.Buffers.Binary;
using System.Text.Json;

static class Sound
{
    const string Reader = "Microsoft.Xna.Framework.Content.SoundEffectReader";
    const uint Xnb = 0x77424e58; // XNBw

    public static void Run(string[] args)
    {
        bool check = args[1] == "check";
        object result;
        try
        {
            if (args[1] == "pack")
            {
                using var source = File.OpenRead(args[3]);
                using var pcm = new MemoryStream();
                var trim = Path.GetExtension(source.Name).Equals(".mp3", StringComparison.OrdinalIgnoreCase)
                    ? Mp3Padding(source) : default;
                source.Position = 0;
                var audio = new Music(args[2]).Decode(source, pcm);
                if (audio.status != "decoded") result = new { error = "audio_" + audio.status };
                else
                {
                    var data = pcm.GetBuffer().AsMemory(0, checked((int)pcm.Length));
                    if (trim.samples * 4 == data.Length && trim.start + trim.end < trim.samples)
                        data = data[(trim.start * 4)..^(trim.end * 4)];
                    result = new Clip(audio.rate, audio.channels, data).Write(args[4], true);
                }
            }
            else
            {
                using var input = new BinaryReader(File.OpenRead(args[3]));
                var status = Read(input, !check, out var clip);
                if (check) result = new { status };
                else if (status != "ok") result = new { error = "sound_xnb_" + status };
                else result = clip.Write(args[4], false);
            }
        }
        catch (Exception ex) when (ex is EndOfStreamException or FormatException or InvalidDataException or OverflowException)
        {
            result = check ? new { status = "invalid" } : new { error = "sound_invalid" };
        }
        catch (Exception)
        {
            result = check ? new { status = "unknown" } : new { error = "sound_io_failed" };
        }
        Console.WriteLine(JsonSerializer.Serialize(result));
    }

    // Read the Xing/Info frame count and LAME delay fields before MP3Sharp closes the stream.
    static (long samples, int start, int end) Mp3Padding(Stream file)
    {
        Span<byte> header = stackalloc byte[180];
        if (file.ReadAtLeast(header, header.Length, false) < header.Length) return default;
        if (header.StartsWith("ID3"u8))
        {
            int size = 0;
            foreach (byte b in header[6..10])
            {
                if (b > 127) return default;
                size = (size << 7) | b;
            }
            file.Position = 10 + size + ((header[5] & 16) != 0 ? 10 : 0);
            if (file.ReadAtLeast(header, header.Length, false) < header.Length) return default;
        }
        if (header[0] != 0xff || (header[1] & 0xe6) != 0xe2) return default;
        bool mpeg1 = (header[1] & 0x18) == 0x18, mono = (header[3] >> 6) == 3;
        int sideInfo = mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17);
        var tag = header[(4 + sideInfo)..];
        if (!tag.StartsWith("Xing"u8) && !tag.StartsWith("Info"u8)) return default;
        uint flags = BinaryPrimitives.ReadUInt32BigEndian(tag[4..]);
        if ((flags & 1) == 0) return default;
        uint frames = BinaryPrimitives.ReadUInt32BigEndian(tag[8..]);
        int offset = 12;
        if ((flags & 2) != 0) offset += 4; // stream length
        if ((flags & 4) != 0) offset += 100; // seek table
        if ((flags & 8) != 0) offset += 4; // quality
        var encoder = tag[offset..];
        if (!encoder.StartsWith("LAME"u8) && !encoder.StartsWith("Lavf"u8) && !encoder.StartsWith("Lavc"u8))
            return default;
        int delay = (encoder[21] << 4) | (encoder[22] >> 4);
        int padding = ((encoder[22] & 15) << 8) | encoder[23];
        // Layer III synthesis delay is separate from the encoder delay. MP3Sharp
        // also emits one stereo frame for the tag, which the frame count excludes.
        const int decoderDelay = 528 + 1;
        int samplesPerFrame = mpeg1 ? 1152 : 576;
        if (padding < decoderDelay) return default;
        return ((frames + 1L) * samplesPerFrame, samplesPerFrame + delay + decoderDelay, padding - decoderDelay);
    }

    static string Read(BinaryReader input, bool extract, out Clip clip)
    {
        clip = null;
        var stream = input.BaseStream;
        uint magic = input.ReadUInt32();
        if ((magic & 0xffffff) != (Xnb & 0xffffff)) return "invalid";
        byte version = input.ReadByte(), flags = input.ReadByte();
        if (input.ReadInt32() != stream.Length) return "invalid";
        if (magic != Xnb || version != 5 || flags > 1) return "unknown";
        int count = input.Read7BitEncodedInt();
        if (count < 1 || count > (stream.Length - stream.Position) / 5) return "invalid";
        var readers = new List<(string type, int version)>();
        for (int i = 0; i < count; i++)
            readers.Add((input.ReadString().Split(',')[0], input.ReadInt32()));
        int shared = input.Read7BitEncodedInt(), root = input.Read7BitEncodedInt();
        if (shared < 0 || root < 1 || root > count) return "invalid";
        var reader = readers[root - 1];
        if (reader.type is "ReLogic.Graphics.DynamicSpriteFontReader" or
            "Microsoft.Xna.Framework.Content.Texture2DReader" or
            "Microsoft.Xna.Framework.Content.SpriteFontReader" or
            "Microsoft.Xna.Framework.Content.SongReader") return "wrong";
        if (reader.type != Reader || reader.version != 0 || shared != 0) return "unknown";

        int formatSize = input.ReadInt32();
        if (formatSize < 16 || formatSize == 17 || formatSize > stream.Length - stream.Position) return "invalid";
        int codec = input.ReadUInt16(), channels = input.ReadUInt16(), rate = input.ReadInt32();
        input.ReadUInt32(); // average bytes per second
        int align = input.ReadUInt16(), bits = input.ReadUInt16();
        stream.Position += formatSize - 16;
        int size = input.ReadInt32();
        // SoundEffectReader reads two loop fields and a duration after the samples.
        if (size <= 0 || size > stream.Length - stream.Position - 12) return "invalid";
        if (codec != 1 || bits != 16) return "unknown";
        if (channels <= 0 || rate <= 0 || align != channels * 2 || size % align != 0) return "invalid";
        if (extract) clip = new(rate, channels, input.ReadBytes(size));
        return "ok";
    }

    record Clip(int Rate, int Channels, ReadOnlyMemory<byte> Samples)
    {
        public object Write(string path, bool pack)
        {
            ushort align = checked((ushort)(Channels * 2));
            if (Rate <= 0 || align == 0 || Samples.IsEmpty || Samples.Length % align != 0)
                throw new InvalidDataException();
            uint bytesPerSecond = checked((uint)Rate * align);
            int frames = Samples.Length / align;
            // Preserve the original XNB writer's floating-point truncation.
            int ms = checked((int)((double)frames / Rate * 1000));
            using var writer = new BinaryWriter(File.Create(path));
            if (pack)
            {
                writer.Write(Xnb);
                writer.Write((byte)5);
                writer.Write((byte)1);
                writer.Write(0); // fill in the file length below
                writer.Write7BitEncodedInt(1);
                writer.Write(Reader);
                writer.Write(0); // reader version
                writer.Write7BitEncodedInt(0); // shared resources
                writer.Write7BitEncodedInt(1); // root reader
                writer.Write(18);
            }
            else
            {
                writer.Write("RIFF"u8);
                writer.Write(36u + (uint)Samples.Length);
                writer.Write("WAVEfmt "u8);
                writer.Write(16);
            }
            writer.Write((ushort)1); // PCM
            writer.Write((ushort)Channels);
            writer.Write(Rate);
            writer.Write(bytesPerSecond);
            writer.Write(align);
            writer.Write((ushort)16);
            if (pack) writer.Write((ushort)0); // WAVEFORMATEX extension size
            else writer.Write("data"u8);
            writer.Write(Samples.Length);
            writer.Write(Samples.Span);
            if (pack)
            {
                writer.Write(0);
                writer.Write(frames);
                writer.Write(ms);
                writer.Seek(6, SeekOrigin.Begin);
                writer.Write(checked((int)writer.BaseStream.Length));
            }
            return new { rate = Rate, channels = Channels, ms };
        }
    }
}
