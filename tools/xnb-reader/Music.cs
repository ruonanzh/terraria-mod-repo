using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Runtime.Loader;
using System.Text.Json;

static class Music
{
    record Result(string status, int rate = 0, int channels = 0);

    public static void Check(string[] args)
    {
        // One process per pack. Load only the decoders used by this pack.
        var vorbis = new Lazy<Type>(() => Decoder(args[1], "NVorbis", "NVorbis.VorbisReader"));
        var mp3 = new Lazy<Type>(() => Decoder(args[1], "MP3Sharp", "XPT.Core.Audio.MP3Sharp.MP3Stream"));
        foreach (string path in args.Skip(3))
        {
            using var file = File.OpenRead(Path.Combine(args[2], path));
            var format = Path.GetExtension(path).ToLowerInvariant();
            Result result;
            try
            {
                result = format == ".wav" ? Wave(file) :
                    format == ".ogg" ? Vorbis(file, vorbis.Value) : Mp3(file, mp3.Value);
            }
            catch (Exception ex)
            {
                var cause = ex.GetBaseException();
                if (format == ".ogg" && cause.Message.Contains("OPUS", StringComparison.OrdinalIgnoreCase))
                    result = new("opus");
                else if (cause is InvalidDataException or EndOfStreamException or ArgumentException ||
                         cause.GetType().Name == "MP3SharpException")
                    result = new("invalid");
                else
                    result = new("unavailable");
            }
            Console.WriteLine(JsonSerializer.Serialize(result));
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

    static Result Vorbis(Stream file, Type type)
    {
        using dynamic reader = Activator.CreateInstance(type, file, true);
        var buffer = new float[2048];
        if (reader.ReadSamples(buffer, 0, buffer.Length) <= 0) return new("invalid");
        while (reader.ReadSamples(buffer, 0, buffer.Length) > 0) { }
        return new("decoded", reader.SampleRate, reader.Channels);
    }

    static Result Mp3(Stream file, Type type)
    {
        using var stream = (Stream)Activator.CreateInstance(type, file);
        var buffer = new byte[4096];
        if (stream.Read(buffer) <= 0) return new("invalid");
        while (stream.Read(buffer) > 0) { }
        // MP3AudioTrack submits the decoded stream as stereo.
        return new("decoded", (int)type.GetProperty("Frequency").GetValue(stream), 2);
    }

    static Result Wave(Stream file)
    {
        using var r = new BinaryReader(file);
        if (r.ReadUInt32() != 0x46464952 || r.ReadUInt32() + 8L > file.Length || r.ReadUInt32() != 0x45564157)
            return new("invalid");
        int channels = 0, rate = 0;
        while (file.Position < file.Length)
        {
            uint id = r.ReadUInt32(), size = r.ReadUInt32();
            long end = file.Position + size;
            if (end > file.Length) return new("invalid");
            if (id == 0x20746d66) // fmt
            {
                if (size < 16) return new("invalid");
                if (r.ReadUInt16() != 1) return new("unknown");
                channels = r.ReadUInt16();
                rate = r.ReadInt32();
                r.ReadUInt32();
                r.ReadUInt16();
                if (r.ReadUInt16() != 16) return new("unknown");
            }
            else if (id == 0x61746164) // data
            {
                if (channels <= 0 || rate <= 0 || size < 2 * channels) return new("invalid");
                return new("decoded", rate, channels);
            }
            file.Position = end + size % 2;
        }
        return new("invalid");
    }
}
