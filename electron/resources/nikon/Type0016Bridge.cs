// Nikon Type0016 MAID client. Layouts follow Maid3.h (#pragma pack(push,2)).
// Nikon SDK binaries ship separately in resources/nikon/type0016/x64.
using System;
using System.IO;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

public sealed partial class Type0016Bridge : IDisposable {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr LoadLibrary(string path);
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr GetProcAddress(IntPtr mod, string name);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool SetDllDirectory(string path);
    [DllImport("kernel32.dll")] static extern bool FreeLibrary(IntPtr mod);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int Entry(IntPtr obj, uint cmd, uint cap, uint type, IntPtr data, IntPtr complete, IntPtr reference);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void Event(IntPtr reference, uint kind, IntPtr data);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int Deliver(IntPtr reference, IntPtr info, IntPtr data);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void Complete(IntPtr obj, uint cmd, uint cap, uint type, IntPtr data, IntPtr reference, int result);
    [StructLayout(LayoutKind.Sequential, Pack=2)] struct MaidObject { public uint type, id; public IntPtr client, module; }
    [StructLayout(LayoutKind.Sequential, Pack=2)] struct MaidEnum { public uint type, elements, value, def; public short bytes; public IntPtr data; }
    [StructLayout(LayoutKind.Sequential, Pack=2)] struct MaidArray { public uint type, elements, d1, d2, d3; public ushort bytes, bits; public IntPtr data; }
    readonly IntPtr library;
    bool disposed;
    bool captureNeedsReconnect, acceptingItems;
    int itemWaitMilliseconds=10000;
    readonly Entry entry;
    readonly Event events;
    readonly Deliver deliver;
    readonly List<Complete> completions = new List<Complete>();
    public static System.Threading.Tasks.Task<string> ReadCommand() { return System.Threading.Tasks.Task.Factory.StartNew<string>(Console.In.ReadLine); }
    IntPtr module, source;
    readonly Queue<uint> items = new Queue<uint>();
    byte[] image;
    uint received;
    string transferError;
    public bool LiveView { get; private set; }
    public bool Connected { get { return source != IntPtr.Zero; } }
    public string Model { get; private set; }
    public uint DeviceId { get; private set; }
    public static void VerifyLayout() {
        if(IntPtr.Size!=8 || Marshal.SizeOf(typeof(MaidObject))!=24 || Marshal.SizeOf(typeof(MaidEnum))!=26 || Marshal.SizeOf(typeof(MaidArray))!=32 || Marshal.OffsetOf(typeof(MaidEnum),"data").ToInt32()!=18 || Marshal.OffsetOf(typeof(MaidArray),"data").ToInt32()!=24)
            throw new Exception("Unexpected MAID x64 ABI layout");
    }
    public Type0016Bridge(string folder) {
        VerifyLayout();
        if (IntPtr.Size != 8) throw new Exception("Type0016 requires 64-bit PowerShell and the SDK x64 binaries.");
        SetDllDirectory(folder);
        Console.Error.WriteLine("[Type0016] LoadLibrary Type0016.md3");
        library = LoadLibrary(Path.Combine(folder, "Type0016.md3"));
        if (library == IntPtr.Zero) throw new Exception("Type0016 LoadLibrary failed (Windows " + Marshal.GetLastWin32Error() + "). Keep all four x64 SDK files together and install Microsoft Visual C++ 2015-2022 x64 Redistributable.");
        Console.Error.WriteLine("[Type0016] Module loaded; resolving MAIDEntryPoint");
        IntPtr proc = GetProcAddress(library, "MAIDEntryPoint");
        if (proc == IntPtr.Zero) { FreeLibrary(library); throw new Exception("Type0016.md3 has no MAIDEntryPoint export."); }
        entry = (Entry)Marshal.GetDelegateForFunctionPointer(proc, typeof(Entry));
        events = OnEvent; deliver = OnData;
        try { InitializeModule(); }
        catch { try { Dispose(); } catch(Exception cleanup) { Console.Error.WriteLine("[Type0016] Initialization cleanup: "+cleanup.Message); } throw; }
    }
    void InitializeModule() {
        module = Open(IntPtr.Zero, 0);
        // Nikon's sample only requests controller mode if ModuleMode advertises Set.
        // Some Type0016 revisions do not expose it; forcing it returns NotSupported (-127).
        if (Supports(module, 0x8101, 4)) {
            Console.Error.WriteLine("[Type0016] ModuleMode supports Set; requesting controller mode");
            Set(module, 0x8101, 3, new IntPtr(1));
        } else {
            Console.Error.WriteLine("[Type0016] ModuleMode Set not advertised; keeping module default mode");
        }
    }
    static IntPtr Buffer(int size) { IntPtr p = Marshal.AllocHGlobal(size); Marshal.Copy(new byte[size], 0, p, size); return p; }
    int Call(IntPtr obj, uint cmd, uint cap, uint type, IntPtr data) { return entry(obj,cmd,cap,type,data,IntPtr.Zero,IntPtr.Zero); }
    static void Check(int r, string operation) {
        if (r == 137) {
            string message="Camera could not lock focus (Nikon OutOfFocus, MAID result 137 during "+operation+"). Aim the focus area at a well-lit, textured subject, not a blank or reflective screen, then retry this shot. For a fixed-distance booth, focus once and switch the lens/camera to manual focus (MF).";
            Console.Error.WriteLine("[Type0016] "+message);
            throw new Exception(message);
        }
        if (r != 0) throw new Exception("Type0016 " + operation + " failed: MAID result " + r);
    }
    void Set(IntPtr obj, uint cap, uint type, IntPtr data) { Check(Call(obj,6,cap,type,data), "CapSet 0x"+cap.ToString("X")); }
    void Callback(IntPtr obj, uint cap, Delegate handler) {
        IntPtr p = Buffer(IntPtr.Size*2);
        try { Marshal.WriteIntPtr(p,Marshal.GetFunctionPointerForDelegate(handler)); Marshal.WriteIntPtr(p,IntPtr.Size,obj); Set(obj,cap,13,p); }
        finally { Marshal.FreeHGlobal(p); }
    }
    bool Supports(IntPtr obj, uint capability, uint operation) {
        IntPtr count=Buffer(4), caps=IntPtr.Zero;
        try {
            Check(Call(obj,3,0,6,count),"GetCapCount"); int n=Marshal.ReadInt32(count);
            if(n<0 || n>8192) throw new Exception("Invalid MAID capability count");
            caps=Buffer(n*272); Check(Call(obj,4,(uint)n,18,caps),"GetCapInfo");
            for(int i=0;i<n;i++) if(unchecked((uint)Marshal.ReadInt32(caps,i*272))==capability) return (Marshal.ReadInt32(caps,i*272+12)&operation)!=0;
            return false;
        } finally { if(caps!=IntPtr.Zero) Marshal.FreeHGlobal(caps); Marshal.FreeHGlobal(count); }
    }
    public void Autofocus() { RequireCamera(); Start(source,30); }
    IntPtr Open(IntPtr parent, uint id) {
        IntPtr p = Buffer(Marshal.SizeOf(typeof(MaidObject)));
        try {
            Console.Error.WriteLine("[Type0016] MAID Open id="+id+" parent="+parent);
            Check(Call(parent,1,id,17,p),"Open " + id);
            Console.Error.WriteLine("[Type0016] MAID Open completed; reading capabilities for id="+id);
        }
        catch { Marshal.FreeHGlobal(p); throw; }
        try { if(Supports(p,3,4)) Callback(p,3,events); Console.Error.WriteLine("[Type0016] Object ready id="+id); return p; }
        catch { Close(p); throw; }
    }
    void Close(IntPtr p) { if(p == IntPtr.Zero) return; try { Call(p,2,0,0,IntPtr.Zero); } finally { Marshal.FreeHGlobal(p); } }
    public void Pump() { if(module != IntPtr.Zero) Call(module,0,0,0,IntPtr.Zero); if(source != IntPtr.Zero) Call(source,0,0,0,IntPtr.Zero); }
    void OnEvent(IntPtr obj, uint kind, IntPtr data) {
        if(obj == source) Console.Error.WriteLine("[Type0016] Source event kind="+kind+" data="+data.ToInt64()+" captureActive="+acceptingItems);
        if(kind == 0 && obj == source && acceptingItems && items.Count<1024) items.Enqueue(unchecked((uint)data.ToInt64()));
        // A removed source is closed outside the native callback, on the next request.
        if(kind == 1 && obj == module && unchecked((uint)data.ToInt64()) == DeviceId) removed = true;
    }
    bool removed;
    public uint[] Devices() {
        Pump(); if(removed) Disconnect();
        IntPtr p = Buffer(Marshal.SizeOf(typeof(MaidEnum))); IntPtr values = IntPtr.Zero;
        try {
            Check(Call(module,7,7,16,p),"get Children");
            MaidEnum e = (MaidEnum)Marshal.PtrToStructure(p,typeof(MaidEnum));
            if(e.elements == 0) return new uint[0];
            if(e.elements > 1024 || e.bytes != 4) throw new Exception("Unexpected MAID Children layout");
            values = Buffer(checked((int)e.elements*4)); e.data=values; Marshal.StructureToPtr(e,p,false);
            Check(Call(module,9,7,16,p),"get Children array");
            uint[] result = new uint[e.elements]; for(int i=0;i<result.Length;i++) result[i]=unchecked((uint)Marshal.ReadInt32(values,i*4)); return result;
        } finally { if(values!=IntPtr.Zero) Marshal.FreeHGlobal(values); Marshal.FreeHGlobal(p); }
    }
    public void Connect(uint id) {
        if(Connected && DeviceId==id && !removed && !captureNeedsReconnect) return;
        Disconnect(); source=Open(module,id); captureNeedsReconnect=false; DeviceId=id; Model="Nikon D5600 / Type0016";
        IntPtr p=Buffer(256);
        try { if(Call(source,7,9,11,p)==0) Model=Marshal.PtrToStringAnsi(p); } finally { Marshal.FreeHGlobal(p); }
    }
    public void Disconnect() { if(source!=IntPtr.Zero) { if(LiveView) { try { SetLiveView(false); } catch {} } Close(source); source=IntPtr.Zero; } LiveView=false; removed=false; acceptingItems=false; captureNeedsReconnect=false; items.Clear(); image=null; received=0; transferError=null; Model=""; }
    void RequireCamera() { if(!Connected || removed) throw new Exception("D5600 disconnected. Retry camera."); }
    bool TryUnsigned(IntPtr obj, uint cap, out uint value, out int result) {
        IntPtr p=Buffer(4);
        try {
            result=Call(obj,7,cap,6,p);
            value=unchecked((uint)Marshal.ReadInt32(p));
            return result==0;
        } finally { Marshal.FreeHGlobal(p); }
    }
    static string LiveViewProhibitHelp(uint flags) {
        // Type0016 Maid3d1.h eNkMAIDLiveViewProhibit, bit 31 (ExpModeScene).
        // Decode only verified flags; keep the raw mask for any other condition.
        if ((flags & 0x80000000u) != 0)
            return "Camera is in SCENE exposure mode. Turn the physical mode dial to P, S, A, or M (P is simplest), then Retry camera. Other reported restrictions may also need resolving.";
        return "";
    }
    public void SetLiveView(bool enabled) {
        RequireCamera();
        uint actual; int statusResult;
        bool readable=TryUnsigned(source,0x823e,out actual,out statusResult);
        Console.Error.WriteLine("[Type0016] LiveView request="+(enabled?"on":"off")+" cameraStatus="+(readable?actual.ToString():"unreadable ("+statusResult+")"));
        if(readable && actual==(enabled?1u:0u)) {
            LiveView=enabled;
            Console.Error.WriteLine("[Type0016] LiveView already in requested state; no CapSet needed");
            return;
        }
        int result=Call(source,6,0x823e,3,new IntPtr(enabled?1:0));
        if(result!=0) {
            // Another queued request or the camera can finish the transition before this Set.
            // Accept only an actual status readback, never turn NotSupported into blind success.
            readable=TryUnsigned(source,0x823e,out actual,out statusResult);
            if(readable) LiveView=actual==1;
            if(readable && actual==(enabled?1u:0u)) {
                Console.Error.WriteLine("[Type0016] LiveView Set returned "+result+" but camera confirms requested state");
                return;
            }
            uint prohibit; int prohibitResult;
            bool haveProhibit=TryUnsigned(source,0x825e,out prohibit,out prohibitResult);
            string detail="Type0016 CapSet 0x823E failed: MAID result "+result+"; requested="+(enabled?"on":"off")
                +"; cameraStatus="+(readable?actual.ToString():"unreadable ("+statusResult+")")
                +"; LiveViewProhibit="+(haveProhibit?"0x"+prohibit.ToString("X"):"unreadable ("+prohibitResult+")");
            string help=haveProhibit ? LiveViewProhibitHelp(prohibit) : "";
            if(help.Length>0) detail=help+" "+detail;
            Console.Error.WriteLine("[Type0016] "+detail);
            throw new Exception(detail);
        }
        LiveView=enabled;
    }
    public string Frame() {
        RequireCamera(); if(!LiveView) return null;
        IntPtr p=Buffer(Marshal.SizeOf(typeof(MaidArray))); IntPtr data=IntPtr.Zero;
        try {
            Check(Call(source,7,0x8247,15,p),"get live view size");
            MaidArray a=(MaidArray)Marshal.PtrToStructure(p,typeof(MaidArray));
            long length=(long)a.elements*a.bytes;
            if(length<=384 || length>32*1024*1024) throw new Exception("Unexpected Type0016 live view length: "+length);
            data=Buffer((int)length); a.data=data; Marshal.StructureToPtr(a,p,false);
            Check(Call(source,9,0x8247,15,p),"get live view image");
            byte[] jpeg=new byte[(int)length-384]; Marshal.Copy(IntPtr.Add(data,384),jpeg,0,jpeg.Length);
            if(jpeg.Length<2 || jpeg[0]!=255 || jpeg[1]!=216) throw new Exception("Type0016 frame has no JPEG after its 384-byte D5600 header");
            return Convert.ToBase64String(jpeg);
        } finally { if(data!=IntPtr.Zero) Marshal.FreeHGlobal(data); Marshal.FreeHGlobal(p); }
    }
    int OnData(IntPtr reference, IntPtr info, IntPtr data) {
        try {
            // NkMAIDDataObjType_File = 0x10. Only file transfers are accepted.
            if((Marshal.ReadInt32(info)&16)==0) throw new Exception("Expected MAID file data; configure camera image quality as JPEG.");
            uint total=unchecked((uint)Marshal.ReadInt32(info,8)), start=unchecked((uint)Marshal.ReadInt32(info,12)), length=unchecked((uint)Marshal.ReadInt32(info,16));
            if(Marshal.ReadInt32(info,20)!=0) throw new Exception("Disk-file delivery is not supported");
            if(total==0 || total>128*1024*1024 || start>total || length>total-start) throw new Exception("Invalid MAID file chunk");
            if(image==null) image=new byte[total];
            if(image.Length!=total) throw new Exception("MAID file size changed during transfer");
            Marshal.Copy(data,image,(int)start,(int)length); received+=length; return 0;
        } catch(Exception e) { transferError=e.Message; return -1; }
    }
    void Start(IntPtr obj, uint cap) {
        bool done=false; int result=0;
        Complete completed=delegate(IntPtr o,uint c,uint p,uint t,IntPtr d,IntPtr r,int code) { result=code; done=true; };
        completions.Add(completed); // Retain even if an abort completion arrives after timeout.
        int initial=entry(obj,5,cap,0,IntPtr.Zero,Marshal.GetFunctionPointerForDelegate(completed),IntPtr.Zero);
        if(initial!=0 && initial!=1) { completions.Remove(completed); Check(initial,"CapStart 0x"+cap.ToString("X")); }
        DateTime until=DateTime.UtcNow.AddSeconds(20);
        while(!done && DateTime.UtcNow<until) { Call(obj,0,0,0,IntPtr.Zero); Pump(); Thread.Sleep(10); }
        if(!done) { Call(obj,12,0,0,IntPtr.Zero); throw new Exception("MAID operation timed out (capability 0x"+cap.ToString("X")+")"); }
        GC.KeepAlive(completed); completions.Remove(completed); Check(result,"completion 0x"+cap.ToString("X"));
    }
    uint ImageDataType(IntPtr item) {
        // Item objects describe available data via DataTypes, NOT Children.
        // Nikon's Type0016 SelectData sample opens the Image data object (id 1).
        // The File flag (16) describes delivery format, not the object to open.
        IntPtr p=Buffer(4);
        try {
            Check(Call(item,7,12,6,p),"item DataTypes");
            uint types=unchecked((uint)Marshal.ReadInt32(p));
            Console.Error.WriteLine("[Type0016] Capture item DataTypes=0x"+types.ToString("X"));
            if((types&1)==0) throw new Exception("Captured item has no full Image data object (DataTypes=0x"+types.ToString("X")+"). A thumbnail or movie cannot be used as a booth photo.");
            return 1;
        } finally { Marshal.FreeHGlobal(p); }
    }
    public string Capture() {
        RequireCamera(); bool resume=LiveView;
        if(captureNeedsReconnect) {
            Console.Error.WriteLine("[Type0016] Reopening camera source before user-requested retry; previous capture outcome uncertain. No automatic shutter retry.");
            uint id=DeviceId; Disconnect(); Connect(id);
        }
        string stage="preparing capture";
        try {
            if(resume) SetLiveView(false);
            Pump(); items.Clear(); image=null; received=0; transferError=null;
            // Reinstall the source callback for this shot, including after reconnect.
            Callback(source,3,events);
            Set(source,0x8305,3,new IntPtr(1)); // Verified Type0016 SaveMedia_SDRAM = 1.
            uint destination; int destinationResult;
            bool readDestination=TryUnsigned(source,0x8305,out destination,out destinationResult);
            Console.Error.WriteLine("[Type0016] Capture SaveMedia requested=1 actual="+(readDestination?destination.ToString():"unavailable")+" readResult="+destinationResult);
            if(readDestination && destination!=1) throw new Exception("Camera did not accept SDRAM capture destination; shutter was not triggered. Retry camera.");
            acceptingItems=true;
            stage="shutter command";
            Console.Error.WriteLine("[Type0016] Capture shutter start");
            Start(source,17);
            Console.Error.WriteLine("[Type0016] Capture shutter completed; queuedItems="+items.Count);
            stage="waiting for image item";
            DateTime until=DateTime.UtcNow.AddMilliseconds(itemWaitMilliseconds);
            while(items.Count==0 && !removed && DateTime.UtcNow<until) { Pump(); Thread.Sleep(20); }
            RequireCamera();
            if(items.Count==0) throw new Exception("Capture command completed, but Nikon delivered no new image item within "+itemWaitMilliseconds+" ms. Photo outcome is uncertain; no automatic second shot was taken. Retry this shot to reopen the camera connection.");
            stage="downloading image";
            IntPtr item=Open(source,items.Dequeue());
            try {
                uint imageType=ImageDataType(item);
                IntPtr obj=Open(item,imageType);
                try { Callback(obj,4,deliver); Start(obj,20); }
                finally { Close(obj); }
            } finally { Close(item); }
            if(transferError!=null) throw new Exception(transferError);
            if(image==null || received!=image.Length || image.Length<2 || image[0]!=255 || image[1]!=216) throw new Exception("No complete JPEG received. JPEG Fine and Large are supported; RAW/NEF transfer is not supported. Set camera image quality to JPEG and retry.");
            string folder=Path.Combine(Path.GetTempPath(),"HappyPix","captures"); Directory.CreateDirectory(folder);
            string path=Path.Combine(folder,Guid.NewGuid().ToString("N")+".jpg"); File.WriteAllBytes(path,image);
            Console.Error.WriteLine("[Type0016] Captured JPEG saved: "+path+" ("+image.Length+" bytes)");
            return path;
        } catch(Exception e) {
            // Focus refusals are normal camera rejections, not stale-session failures.
            if(!e.Message.Contains("MAID result 137")) captureNeedsReconnect=true;
            Console.Error.WriteLine("[Type0016] Capture failed stage="+stage+" reconnectBeforeNextShot="+captureNeedsReconnect+": "+e.Message);
            throw;
        } finally { acceptingItems=false; items.Clear(); image=null; if(resume && Connected && !removed) { try { SetLiveView(true); } catch(Exception e) { Console.Error.WriteLine("Type0016 preview restart: "+e.Message); } } }
    }
    public void Dispose() { if(disposed) return; disposed=true; try { Disconnect(); } finally { if(module!=IntPtr.Zero) { Close(module); module=IntPtr.Zero; } if(library!=IntPtr.Zero) FreeLibrary(library); } }
}
