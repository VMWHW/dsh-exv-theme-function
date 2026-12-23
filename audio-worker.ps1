#requires -Version 5
# DSH EXV Theme Function - audio-response WASAPI loopback worker (Windows only)
# Emits NDJSON on stdout: {"t":<ms>,"bands":[120 values 0..1]}
# Audio is processed in memory only; nothing is written to disk or sent over the network.
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }

Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace DshExvAudio
{
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, [MarshalAs(UnmanagedType.Interface)] out IMMDevice device);
        [PreserveSig] int GetDevice(string id, [MarshalAs(UnmanagedType.Interface)] out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, uint clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        [PreserveSig] int OpenPropertyStore(uint access, out IntPtr store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetState(out uint state);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioClient
    {
        [PreserveSig] int Initialize(int shareMode, uint streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr sessionGuid);
        [PreserveSig] int GetBufferSize(out uint frames);
        [PreserveSig] int GetStreamLatency(out long latency);
        [PreserveSig] int GetCurrentPadding(out uint padding);
        [PreserveSig] int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
        [PreserveSig] int GetMixFormat(out IntPtr format);
        [PreserveSig] int GetDevicePeriod(out long defaultPeriod, out long minimumPeriod);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr handle);
        [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    }

    [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong devicePosition, out ulong qpcPosition);
        [PreserveSig] int ReleaseBuffer(uint frames);
        [PreserveSig] int GetNextPacketSize(out uint frames);
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct WAVEFORMATEX
    {
        public ushort wFormatTag;
        public ushort nChannels;
        public uint nSamplesPerSec;
        public uint nAvgBytesPerSec;
        public ushort nBlockAlign;
        public ushort wBitsPerSample;
        public ushort cbSize;
    }

    public sealed class LoopbackSpectrum
    {
        private const int BANDS = 120;
        private const int N = 2048;
        private const int AUDCLNT_SHAREMODE_SHARED = 0;
        private const uint AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000;
        private const uint CLSCTX_ALL = 23;
        private const uint AUDCLNT_BUFFERFLAGS_SILENT = 0x2;
        private const double DB_FLOOR = -84.0;
        private const double DB_CEIL = -6.0;
        private const double TILT_DB = 15.0;
        private const double F_LO = 30.0;
        private const double F_HI = 16000.0;

        private readonly object gate = new object();
        private float[] latest = new float[BANDS];
        private long frameCounter = 0;
        private bool hasFrame = false;
        private string errorText = null;
        private Thread thread = null;
        private volatile bool running = false;

        public string ErrorText
        {
            get { lock (gate) { return errorText; } }
        }

        public void Start()
        {
            lock (gate)
            {
                if (thread != null) return;
                running = true;
                thread = new Thread(CaptureLoop);
                thread.IsBackground = true;
                thread.Name = "DshAudioSpectrum";
                thread.Start();
            }
        }

        public void Stop()
        {
            running = false;
            Thread t;
            lock (gate) { t = thread; }
            if (t != null) { try { t.Join(500); } catch { } }
        }

        public string BandsJson()
        {
            lock (gate)
            {
                if (!hasFrame || errorText != null) return null;
                StringBuilder sb = new StringBuilder(720);
                sb.Append('[');
                for (int i = 0; i < BANDS; i++)
                {
                    if (i > 0) sb.Append(',');
                    float v = latest[i];
                    if (v < 0f) v = 0f;
                    if (v > 1f) v = 1f;
                    sb.Append(v.ToString("0.000", CultureInfo.InvariantCulture));
                }
                sb.Append(']');
                return sb.ToString();
            }
        }

        private static void Check(int hr, string what)
        {
            if (hr < 0) throw new COMException(what + " failed (HRESULT 0x" + hr.ToString("X8", CultureInfo.InvariantCulture) + ")", hr);
        }

        private static void Release(object value)
        {
            try { if (value != null && Marshal.IsComObject(value)) Marshal.ReleaseComObject(value); } catch { }
        }

        private static double ReadSample(IntPtr data, int kind, int bits, int channels, int frame, int ch, short[] pcm16, int[] pcm32, float[] flo)
        {
            int index = frame * channels + ch;
            if (kind == 0) return flo[index];
            if (kind == 1) return pcm16[index] / 32768.0;
            if (kind == 2) return pcm32[index] / 2147483648.0;
            int off = index * 3;
            int lo = Marshal.ReadByte(data, off);
            int mid = Marshal.ReadByte(data, off + 1);
            int hi = (sbyte)Marshal.ReadByte(data, off + 2);
            int value = lo | (mid << 8) | (hi << 16);
            return value / 8388608.0;
        }

        private void CaptureLoop()
        {
            IMMDeviceEnumerator enumerator = null;
            IMMDevice device = null;
            IAudioClient client = null;
            IAudioCaptureClient capture = null;
            IntPtr mixFormat = IntPtr.Zero;
            bool clientStarted = false;
            try
            {
                Guid clsid = new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E");
                enumerator = (IMMDeviceEnumerator)Activator.CreateInstance(Type.GetTypeFromCLSID(clsid));
                Check(enumerator.GetDefaultAudioEndpoint(0, 0, out device), "GetDefaultAudioEndpoint");
                Guid iidClient = typeof(IAudioClient).GUID;
                object clientObj;
                Check(device.Activate(ref iidClient, CLSCTX_ALL, IntPtr.Zero, out clientObj), "Activate IAudioClient");
                client = (IAudioClient)clientObj;
                Check(client.GetMixFormat(out mixFormat), "GetMixFormat");
                WAVEFORMATEX wf = (WAVEFORMATEX)Marshal.PtrToStructure(mixFormat, typeof(WAVEFORMATEX));
                int rate = (int)wf.nSamplesPerSec;
                int channels = wf.nChannels;
                int bits = wf.wBitsPerSample;
                int tag = wf.wFormatTag;
                if (tag == 0xFFFE)
                {
                    Guid sub = (Guid)Marshal.PtrToStructure(new IntPtr(mixFormat.ToInt64() + 24), typeof(Guid));
                    string subText = sub.ToString();
                    if (subText.StartsWith("00000003-", StringComparison.OrdinalIgnoreCase)) tag = 3;
                    else if (subText.StartsWith("00000001-", StringComparison.OrdinalIgnoreCase)) tag = 1;
                }
                int kind;
                if (tag == 3 && bits == 32) kind = 0;
                else if (tag == 1 && bits == 16) kind = 1;
                else if (tag == 1 && bits == 24) kind = 3;
                else if (tag == 1 && bits == 32) kind = 2;
                else throw new NotSupportedException("Unsupported mix format: tag=" + tag + " bits=" + bits + " rate=" + rate + " channels=" + channels);
                if (channels <= 0 || rate <= 0) throw new NotSupportedException("Invalid mix format");
                Check(client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 2000000, 0, mixFormat, IntPtr.Zero), "IAudioClient.Initialize");
                Guid iidCapture = typeof(IAudioCaptureClient).GUID;
                object captureObj;
                Check(client.GetService(ref iidCapture, out captureObj), "GetService IAudioCaptureClient");
                capture = (IAudioCaptureClient)captureObj;
                Check(client.Start(), "IAudioClient.Start");
                clientStarted = true;

                float[] ring = new float[N];
                int write = 0;
                double[] window = new double[N];
                double windowSum = 0.0;
                for (int i = 0; i < N; i++)
                {
                    window[i] = 0.5 * (1.0 - Math.Cos(2.0 * Math.PI * i / (N - 1)));
                    windowSum += window[i];
                }
                int[] rev = new int[N];
                int revBits = 0;
                for (int x = N; x > 1; x >>= 1) revBits++;
                for (int i = 0; i < N; i++)
                {
                    int r = 0;
                    for (int b = 0; b < revBits; b++) { r = (r << 1) | ((i >> b) & 1); }
                    rev[i] = r;
                }
                double[] cosT = new double[N / 2];
                double[] sinT = new double[N / 2];
                for (int i = 0; i < N / 2; i++)
                {
                    double ang = -2.0 * Math.PI * i / N;
                    cosT[i] = Math.Cos(ang);
                    sinT[i] = Math.Sin(ang);
                }
                double[] re = new double[N];
                double[] im = new double[N];
                int[] binLo = new int[BANDS];
                int[] binHi = new int[BANDS];
                double fHi = Math.Min(F_HI, rate * 0.5 * 0.98);
                double fLo = Math.Min(F_LO, fHi / 10.0);
                double logSpan = Math.Log(fHi / fLo);
                for (int i = 0; i < BANDS; i++)
                {
                    double f0 = fLo * Math.Exp(logSpan * i / BANDS);
                    double f1 = fLo * Math.Exp(logSpan * (i + 1) / BANDS);
                    int lo = (int)Math.Floor(f0 * N / rate);
                    int hi = (int)Math.Ceiling(f1 * N / rate);
                    if (lo < 1) lo = 1;
                    if (hi > N / 2) hi = N / 2;
                    if (hi < lo) hi = lo;
                    binLo[i] = lo;
                    binHi[i] = hi;
                }

                Stopwatch stale = Stopwatch.StartNew();
                uint next = 0;
                while (running)
                {
                    Check(capture.GetNextPacketSize(out next), "GetNextPacketSize");
                    if (next == 0)
                    {
                        if (stale.ElapsedMilliseconds > 110)
                        {
                            lock (gate)
                            {
                                bool nonzero = false;
                                for (int i = 0; i < BANDS; i++) { if (latest[i] != 0f) { nonzero = true; break; } }
                                if (nonzero || !hasFrame)
                                {
                                    latest = new float[BANDS];
                                    hasFrame = true;
                                    frameCounter++;
                                }
                            }
                        }
                        Thread.Sleep(4);
                        continue;
                    }
                    bool got = false;
                    while (next > 0 && running)
                    {
                        IntPtr data;
                        uint frames, flags;
                        ulong devPos, qpcPos;
                        Check(capture.GetBuffer(out data, out frames, out flags, out devPos, out qpcPos), "GetBuffer");
                        try
                        {
                            if (frames > 0)
                            {
                                if ((flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || data == IntPtr.Zero || kind == 3)
                                {
                                    if ((flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || data == IntPtr.Zero)
                                    {
                                        long total = (long)frames * channels;
                                        for (long i = 0; i < total; i++) { ring[write] = 0f; write++; if (write >= N) write = 0; }
                                    }
                                    else
                                    {
                                        for (int f = 0; f < (int)frames; f++)
                                        {
                                            double sum = 0.0;
                                            for (int ch = 0; ch < channels; ch++) sum += ReadSample(data, kind, bits, channels, f, ch, null, null, null);
                                            ring[write] = (float)(sum / channels);
                                            write++; if (write >= N) write = 0;
                                        }
                                    }
                                }
                                else if (kind == 0)
                                {
                                    float[] tmp = new float[(int)frames * channels];
                                    Marshal.Copy(data, tmp, 0, tmp.Length);
                                    for (int f = 0; f < (int)frames; f++)
                                    {
                                        double sum = 0.0;
                                        int baseIx = f * channels;
                                        for (int ch = 0; ch < channels; ch++) sum += tmp[baseIx + ch];
                                        ring[write] = (float)(sum / channels);
                                        write++; if (write >= N) write = 0;
                                    }
                                }
                                else if (kind == 1)
                                {
                                    short[] tmp = new short[(int)frames * channels];
                                    Marshal.Copy(data, tmp, 0, tmp.Length);
                                    for (int f = 0; f < (int)frames; f++)
                                    {
                                        double sum = 0.0;
                                        int baseIx = f * channels;
                                        for (int ch = 0; ch < channels; ch++) sum += tmp[baseIx + ch] / 32768.0;
                                        ring[write] = (float)(sum / channels);
                                        write++; if (write >= N) write = 0;
                                    }
                                }
                                else
                                {
                                    int[] tmp = new int[(int)frames * channels];
                                    Marshal.Copy(data, tmp, 0, tmp.Length);
                                    for (int f = 0; f < (int)frames; f++)
                                    {
                                        double sum = 0.0;
                                        int baseIx = f * channels;
                                        for (int ch = 0; ch < channels; ch++) sum += tmp[baseIx + ch] / 2147483648.0;
                                        ring[write] = (float)(sum / channels);
                                        write++; if (write >= N) write = 0;
                                    }
                                }
                                got = true;
                            }
                        }
                        finally
                        {
                            Check(capture.ReleaseBuffer(frames), "ReleaseBuffer");
                        }
                        Check(capture.GetNextPacketSize(out next), "GetNextPacketSize");
                    }
                    if (!got) continue;
                    stale.Restart();
                    // Copy the newest N mono samples in chronological order and window them.
                    for (int i = 0; i < N; i++)
                    {
                        float s = ring[(write + i) % N];
                        double x = s * window[i];
                        int r = rev[i];
                        re[r] = x;
                        im[r] = 0.0;
                    }
                    for (int len = 2; len <= N; len <<= 1)
                    {
                        int half = len >> 1;
                        int tableStep = N / len;
                        for (int baseIx = 0; baseIx < N; baseIx += len)
                        {
                            int k = 0;
                            for (int j = 0; j < half; j++, k += tableStep)
                            {
                                int a = baseIx + j;
                                int b = a + half;
                                double wr = cosT[k];
                                double wi = sinT[k];
                                double tr = re[b] * wr - im[b] * wi;
                                double ti = re[b] * wi + im[b] * wr;
                                double ur = re[a];
                                double ui = im[a];
                                re[b] = ur - tr;
                                im[b] = ui - ti;
                                re[a] = ur + tr;
                                im[a] = ui + ti;
                            }
                        }
                    }
                    float[] bands = new float[BANDS];
                    for (int i = 0; i < BANDS; i++)
                    {
                        int lo = binLo[i];
                        int hi = binHi[i];
                        double power = 0.0;
                        for (int k = lo; k <= hi; k++)
                        {
                            double mag = Math.Sqrt(re[k] * re[k] + im[k] * im[k]);
                            double amp = 2.0 * mag / windowSum;
                            power += amp * amp;
                        }
                        double rms = Math.Sqrt(power / (hi - lo + 1));
                        double db = 20.0 * Math.Log10(rms + 1e-12) + TILT_DB * ((double)i / (BANDS - 1));
                        double v = (db - DB_FLOOR) / (DB_CEIL - DB_FLOOR);
                        if (v < 0.0) v = 0.0;
                        if (v > 1.0) v = 1.0;
                        bands[i] = (float)v;
                    }
                    lock (gate)
                    {
                        latest = bands;
                        hasFrame = true;
                        frameCounter++;
                    }
                }
            }
            catch (Exception ex)
            {
                lock (gate) { errorText = ex.Message; }
            }
            finally
            {
                running = false;
                try { if (clientStarted && client != null) client.Stop(); } catch { }
                Release(capture);
                Release(client);
                Release(device);
                Release(enumerator);
                if (mixFormat != IntPtr.Zero) { try { Marshal.FreeCoTaskMem(mixFormat); } catch { } }
            }
        }
    }
}
'@

$tap = New-Object DshExvAudio.LoopbackSpectrum
$sw = [System.Diagnostics.Stopwatch]::StartNew()
try {
    $tap.Start()
    while ($true) {
        $err = $tap.ErrorText
        if ($err) {
            [Console]::Error.WriteLine('audio-worker: ' + $err)
            exit 2
        }
        $json = $tap.BandsJson()
        if ($null -ne $json) {
            [Console]::Out.WriteLine('{"t":' + $sw.ElapsedMilliseconds + ',"bands":' + $json + '}')
            [Console]::Out.Flush()
        }
        Start-Sleep -Milliseconds 16
    }
} catch {
    try { [Console]::Error.WriteLine('audio-worker: ' + $_.Exception.Message) } catch { }
    exit 2
}
