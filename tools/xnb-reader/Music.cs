using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Runtime.Loader;
using System.Text.Json;

class Music(string game)
{
    public record Result(string status, int rate = 0, int channels = 0);
    readonly Lazy<Type> vorbis = new(() => Decoder(game, "NVorbis", "NVorbis.VorbisReader"));
    readonly Lazy<Type> mp3 = new(() => Decoder(game, "MP3Sharp", "XPT.Core.Audio.MP3Sharp.MP3Stream"));

    public static void Check(string[] args)
    {
        // One process per pack. Load only the decoders used by this pack.
        var music = new Music(args[1]);
        foreach (string path in args.Skip(3))
        {
            using var file = File.OpenRead(Path.Combine(args[2], path));
            Console.WriteLine(JsonSerializer.Serialize(music.Decode(file)));
        }
    }

    // Music validation streams and discards samples. Sound packing retains PCM16.
    public Result Decode(FileStream file, Stream pcm = null)
    {
        var format = Path.GetExtension(file.Name).ToLowerInvariant();
        try
        {
            return format switch
            {
                ".wav" => Wave(file, pcm),
                ".ogg" => Vorbis(file, vorbis.Value, pcm),
                ".mp3" => Mp3(file, mp3.Value, pcm),
                _ => new("unknown")
            };
        }
        catch (Exception ex)
        {
            var cause = ex.GetBaseException();
            if (format == ".ogg" && cause.Message.Contains("OPUS", StringComparison.OrdinalIgnoreCase))
                return new("opus");
            if (cause is InvalidDataException or EndOfStreamException or ArgumentException ||
                cause.GetType().Name == "MP3SharpException")
                return new("invalid");
            return new("unavailable");
        }
    }

    static Type Decoder(string game, string name, string type)
    {
        using var pe = new PEReader(File.OpenRead(game));
        var md = pe.GetMetadataReader();
        var data = pe.GetSectionData(pe.PEHeaders.CorHeader.ResourcesDirectory.RelativeVirtualAddress);
        foreach (var handle in md.ManifestResources)
        {
            var res = md.GetManifestResource(handle);
            if (!md.GetString(res.Name).EndsWith("." + name + ".dll", StringComparison.Ordinal)) continue;
            var r = data.GetReader((int)res.Offset, data.Length - (int)res.Offset);
            using var input = new MemoryStream(r.ReadBytes(r.ReadInt32()));
            return AssemblyLoadContext.Default.LoadFromStream(input).GetType(type, throwOnError: true);
        }
        throw new TypeLoadException(type);
    }

    static Result Vorbis(Stream file, Type type, Stream pcm)
    {
        using dynamic reader = Activator.CreateInstance(type, file, true);
        var buffer = new float[2048];
        int count = reader.ReadSamples(buffer, 0, buffer.Length);
        if (count <= 0) return new("invalid");
        do
        {
            if (pcm == null) continue;
            for (int i = 0; i < count; i++)
            {
                short sample = (short)(Math.Clamp(buffer[i], -1f, 1f) * 32767);
                pcm.WriteByte((byte)sample);
                pcm.WriteByte((byte)(sample >> 8));
            }
        }
        while ((count = reader.ReadSamples(buffer, 0, buffer.Length)) > 0);
        return new("decoded", reader.SampleRate, reader.Channels);
    }

    static Result Mp3(Stream file, Type type, Stream pcm)
    {
        using var stream = (Stream)Activator.CreateInstance(type, file);
        var buffer = new byte[4096];
        int count = stream.Read(buffer);
        if (count <= 0) return new("invalid");
        do { pcm?.Write(buffer, 0, count); } while ((count = stream.Read(buffer)) > 0);
        // MP3AudioTrack submits the decoded stream as stereo.
        return new("decoded", (int)type.GetProperty("Frequency").GetValue(stream), 2);
    }

    static Result Wave(Stream file, Stream pcm)
    {
        using var r = new BinaryReader(file);
        if (r.ReadUInt32() != 0x46464952 || r.ReadUInt32() + 8L > file.Length || r.ReadUInt32() != 0x45564157)
            return new("invalid");
        int channels = 0, rate = 0, width = 0;
        while (file.Position < file.Length)
        {
            uint id = r.ReadUInt32(), size = r.ReadUInt32();
            long end = file.Position + size;
            if (end > file.Length) return new("invalid");
            if (id == 0x20746d66) // fmt
            {
                if (size < 16) return new("invalid");
                int format = r.ReadUInt16();
                if (format != 1 && (pcm == null || format != 0xfffe)) return new("unknown");
                channels = r.ReadUInt16();
                rate = r.ReadInt32();
                r.ReadUInt32();
                int align = r.ReadUInt16(), bits = r.ReadUInt16();
                if (format == 0xfffe) // WAVE_FORMAT_EXTENSIBLE
                {
                    if (size < 40 || r.ReadUInt16() < 22) return new("invalid");
                    file.Position += 6; // valid bits and channel mask
                    if (new Guid(r.ReadBytes(16)) != new Guid("00000001-0000-0010-8000-00aa00389b71"))
                        return new("unknown");
                }
                if (bits != 16 && (pcm == null || bits is not (8 or 24 or 32))) return new("unknown");
                width = bits / 8;
                if (pcm != null && align != channels * width) return new("invalid");
            }
            else if (id == 0x61746164) // data
            {
                if (channels <= 0 || rate <= 0 || size < width * channels) return new("invalid");
                if (pcm != null)
                {
                    if (size % (channels * width) != 0 || size > int.MaxValue) return new("invalid");
                    var data = r.ReadBytes((int)size);
                    if (width == 2) pcm.Write(data);
                    else for (int i = 0; i < data.Length; i += width)
                    {
                        // 8-bit PCM is unsigned. Wider samples store the high bits last.
                        pcm.WriteByte(width == 1 ? (byte)0 : data[i + width - 2]);
                        pcm.WriteByte(width == 1 ? (byte)(data[i] ^ 128) : data[i + width - 1]);
                    }
                }
                return new("decoded", rate, channels);
            }
            file.Position = end + size % 2;
        }
        return new("invalid");
    }
}
