// Compiled together with the bridge by Test-Type0016Bridge.ps1. No Nikon SDK or camera needed.
public sealed partial class Type0016Bridge {
    Type0016Bridge(Entry fake) {
        entry=fake; events=OnEvent; deliver=OnData;
        try { InitializeModule(); } catch { Dispose(); throw; }
    }
    static void Assert(bool value, string message) { if(!value) throw new Exception("MAID mock test: "+message); }
    public static void RunMockTests() {
        VerifyLayout();
        Assert(LiveViewProhibitHelp(0x80000000u).Contains("SCENE"),"decode Nikon bit 31 as SCENE exposure mode");
        Assert(LiveViewProhibitHelp(0x80000020u).Contains("SCENE"),"decode SCENE even with other prohibition flags");
        Assert(LiveViewProhibitHelp(0).Length==0 && LiveViewProhibitHelp(0x20).Length==0,"do not mislabel unrelated prohibition flags as SCENE");
        byte[] jpeg={255,216,10,20,255,217};
        bool corruptFrame=false;
        bool advertiseMode=false, rejectMode=false;
        int modeWrites=0, acquired=0;
        uint itemTypes=1;
        bool cameraLive=false, rejectLive=false, applyThenReject=false;
        int liveWrites=0;
        int captureError=0;
        bool completionError=false, suppressItem=false;
        int sourceOpens=0, shutterStarts=0;
        uint destinationReadback=1;
        var callbacks=new Dictionary<IntPtr,Dictionary<uint,IntPtr>>();
        Entry fake=delegate(IntPtr obj,uint command,uint cap,uint type,IntPtr data,IntPtr complete,IntPtr reference) {
            uint objectType=obj==IntPtr.Zero ? 0 : unchecked((uint)Marshal.ReadInt32(obj));
            if(command==1) {
                Assert(type==17,"Open must use ObjectPtr");
                if(objectType==1) sourceOpens++;
                if(objectType==3) Assert(cap==1,"must open full Image object id 1, not File flag 16 or thumbnail 8");
                Marshal.WriteInt32(data,(int)objectType+1); Marshal.WriteInt32(data,4,(int)cap);
                callbacks[data]=new Dictionary<uint,IntPtr>();
            } else if(command==2) { callbacks.Remove(obj); }
            else if(command==3) { Marshal.WriteInt32(data,advertiseMode ? 2 : 1); }
            else if(command==4) {
                Marshal.WriteInt32(data,3); Marshal.WriteInt32(data,12,4);
                if(advertiseMode) { Marshal.WriteInt32(data,272,0x8101); Marshal.WriteInt32(data,272+12,4); }
            }
            else if(command==6 && cap==0x8101) {
                modeWrites++;
                Assert(advertiseMode,"must not set unadvertised ModuleMode");
                Assert(type==3 && data.ToInt64()==1,"controller mode uses Unsigned value 1");
                return rejectMode ? -127 : 0;
            }
            else if(command==7 && cap==0x8305) { Marshal.WriteInt32(data,unchecked((int)destinationReadback)); }
            else if(command==7 && cap==0x823e) { Marshal.WriteInt32(data,cameraLive?1:0); }
            else if(command==7 && cap==0x825e) { Marshal.WriteInt32(data,rejectLive?0x20:0); }
            else if(command==6 && cap==0x823e) {
                liveWrites++;
                bool wanted=data.ToInt64()==1;
                if(cameraLive==wanted || rejectLive) return -127;
                cameraLive=wanted;
                return applyThenReject ? -127 : 0;
            }
            else if(command==6 && type==13) { callbacks[obj][cap]=Marshal.ReadIntPtr(data); }
            else if(command==7 && cap==7) {
                if(objectType==3) return -127; // Reproduce physical D5600: item Children is unsupported.
                Assert(type==16,"Children must use EnumPtr");
                Marshal.StructureToPtr(new MaidEnum { type=2,elements=1,bytes=4 },data,false);
            } else if(command==9 && cap==7) {
                MaidEnum e=(MaidEnum)Marshal.PtrToStructure(data,typeof(MaidEnum));
                Marshal.WriteInt32(e.data,objectType==1 ? 7 : 16);
            } else if(command==7 && cap==12) {
                Assert(objectType==3 && type==6,"item DataTypes must use UnsignedPtr");
                Marshal.WriteInt32(data,unchecked((int)itemTypes));
            } else if(command==7 && cap==9) {
                byte[] name=System.Text.Encoding.ASCII.GetBytes("Nikon D5600\0"); Marshal.Copy(name,0,data,name.Length);
            } else if(command==7 && cap==0x8247) {
                Assert(type==15,"Frame size must use ArrayPtr");
                Marshal.StructureToPtr(new MaidArray { elements=(uint)jpeg.Length+384,bytes=1 },data,false);
            } else if(command==9 && cap==0x8247) {
                MaidArray a=(MaidArray)Marshal.PtrToStructure(data,typeof(MaidArray));
                Marshal.Copy(jpeg,0,IntPtr.Add(a.data,384),jpeg.Length);
                if(corruptFrame) Marshal.WriteByte(a.data,384,0);
            } else if(command==5) {
                if(cap==17) shutterStarts++;
                if(cap==17 && captureError!=0) {
                    if(!completionError) return captureError;
                    Complete failed=(Complete)Marshal.GetDelegateForFunctionPointer(complete,typeof(Complete));
                    failed(obj,command,cap,type,data,reference,captureError);
                    return 1;
                }
                if(cap==17 && !suppressItem) {
                    Event added=(Event)Marshal.GetDelegateForFunctionPointer(callbacks[obj][3],typeof(Event));
                    added(obj,0,new IntPtr(42));
                } else if(cap==20) {
                    acquired++;
                    Assert(objectType==4 && Marshal.ReadInt32(obj,4)==1,"Acquire must target the Image data object");
                    Deliver deliver=(Deliver)Marshal.GetDelegateForFunctionPointer(callbacks[obj][4],typeof(Deliver));
                    IntPtr info=Buffer(28), bytes=Buffer(jpeg.Length);
                    try {
                        Marshal.Copy(jpeg,0,bytes,jpeg.Length);
                        Marshal.WriteInt32(info,16); Marshal.WriteInt32(info,4,1); Marshal.WriteInt32(info,8,jpeg.Length);
                        Marshal.WriteInt32(info,16,2); Assert(deliver(obj,info,bytes)==0,"first file chunk");
                        Marshal.WriteInt32(info,12,2); Marshal.WriteInt32(info,16,jpeg.Length-2);
                        Assert(deliver(obj,info,IntPtr.Add(bytes,2))==0,"second file chunk");
                    } finally { Marshal.FreeHGlobal(info); Marshal.FreeHGlobal(bytes); }
                }
                Complete finished=(Complete)Marshal.GetDelegateForFunctionPointer(complete,typeof(Complete));
                finished(obj,command,cap,type,data,reference,0);
            }
            return 0;
        };
        using(var bridge=new Type0016Bridge(fake)) {
            uint[] devices=bridge.Devices(); Assert(devices.Length==1 && devices[0]==7,"discovery");
            bridge.Connect(7); Assert(bridge.Connected && bridge.Model=="Nikon D5600","connect and model name");
            // Camera may retain live view across a host restart while bridge's flag starts false.
            cameraLive=true;
            bridge.SetLiveView(true);
            Assert(bridge.LiveView && liveWrites==0,"adopt actual live view state without redundant Set");
            bridge.SetLiveView(true);
            Assert(liveWrites==0,"repeated start must be idempotent");
            bridge.SetLiveView(false);
            int stoppedWrites=liveWrites;
            bridge.SetLiveView(false);
            Assert(liveWrites==stoppedWrites,"repeated stop must be idempotent");
            rejectLive=true;
            bool prohibited=false;
            try { bridge.SetLiveView(true); }
            catch(Exception error) { prohibited=error.Message.Contains("-127") && error.Message.Contains("LiveViewProhibit=0x20"); }
            Assert(prohibited && !bridge.LiveView,"a real rejection must remain an error, with camera diagnostics");
            rejectLive=false; applyThenReject=true;
            bridge.SetLiveView(true);
            Assert(bridge.LiveView && cameraLive,"accept nonzero Set only if status readback confirms success");
            applyThenReject=false;
            Assert(bridge.Frame()==Convert.ToBase64String(jpeg),"strip exactly 384 header bytes");
            corruptFrame=true; bool rejected=false;
            try { bridge.Frame(); } catch(Exception) { rejected=true; }
            Assert(rejected,"reject corrupt live view JPEG"); corruptFrame=false;
            string file=bridge.Capture();
            try { Assert(Convert.ToBase64String(File.ReadAllBytes(file))==Convert.ToBase64String(jpeg),"acquire newly captured JPEG chunks"); }
            finally { File.Delete(file); }
            Assert(bridge.LiveView,"restart preview after capture");
            Assert(acquired==1,"one capture must acquire one full image");
            itemTypes=1|8|16; // Image + thumbnail + File delivery flag still opens id 1.
            file=bridge.Capture(); File.Delete(file);
            Assert(acquired==2,"repeat capture with mixed data flags");
            itemTypes=8;
            bool noImage=false;
            try { file=bridge.Capture(); File.Delete(file); }
            catch(Exception error) { noImage=error.Message.Contains("no full Image data object"); }
            Assert(noImage && acquired==2,"do not substitute a thumbnail when no full Image is advertised");
            Assert(bridge.LiveView,"preview survives a failed item transfer");
            itemTypes=1;
            captureError=137;
            foreach(bool atCompletion in new bool[] {false,true}) {
                completionError=atCompletion;
                bool outOfFocus=false;
                try { file=bridge.Capture(); File.Delete(file); }
                catch(Exception error) { outOfFocus=error.Message.Contains("could not lock focus") && error.Message.Contains("137"); }
                Assert(outOfFocus && acquired==2,"explain immediate and completion OutOfFocus, never acquire a stale photo");
                Assert(bridge.LiveView,"focus refusal must preserve preview availability");
                Assert(bridge.completions.Count==0,"focus failures must release completed delegates");
            }
            captureError=0;
            file=bridge.Capture(); File.Delete(file);
            Assert(acquired==3,"next capture succeeds after focus recovery");
            int opensBefore=sourceOpens;
            // An uncertain timeout must not fire a second shutter automatically.
            suppressItem=true; bridge.itemWaitMilliseconds=20;
            int startsBefore=shutterStarts;
            bool noItem=false;
            try { file=bridge.Capture(); File.Delete(file); }
            catch(Exception error) { noItem=error.Message.Contains("outcome is uncertain"); }
            Assert(noItem && shutterStarts==startsBefore+1,"missing item must fail without duplicate shot");
            Assert(bridge.captureNeedsReconnect && bridge.items.Count==0,"uncertain capture flags next shot for reconnect");
            bridge.OnEvent(bridge.source,0,new IntPtr(999));
            Assert(bridge.items.Count==0,"ignore late image events outside active capture");
            suppressItem=false;
            file=bridge.Capture(); File.Delete(file);
            Assert(sourceOpens==opensBefore+1 && acquired==4,"user retry reopens source and captures a fresh image");
            Assert(!bridge.captureNeedsReconnect,"successful reconnect clears recovery state");
            destinationReadback=0; startsBefore=shutterStarts;
            bool wrongDestination=false;
            try { file=bridge.Capture(); File.Delete(file); }
            catch(Exception error) { wrongDestination=error.Message.Contains("destination"); }
            Assert(wrongDestination && shutterStarts==startsBefore,"do not trigger shutter when destination is wrong");
            destinationReadback=1;
            // Exercise a large multi-chunk payload, not physical camera JPEG decoding.
            jpeg=new byte[12*1024*1024]; jpeg[0]=255; jpeg[1]=216;
            file=bridge.Capture();
            try { Assert(new FileInfo(file).Length==jpeg.Length,"large JPEG payload transfer without reducing camera quality"); }
            finally { File.Delete(file); }
            bridge.Autofocus();
            bridge.OnEvent(bridge.module,1,new IntPtr(7));
            bridge.Devices(); Assert(!bridge.Connected,"disconnect after remove event");
        }
        Assert(callbacks.Count==0,"all opened objects closed");
        Assert(modeWrites==0,"unsupported ModuleMode must be skipped");
        advertiseMode=true;
        using(var bridge=new Type0016Bridge(fake)) { Assert(modeWrites==1,"advertised ModuleMode must be set"); }
        rejectMode=true;
        bool modeFailed=false;
        try { using(var bridge=new Type0016Bridge(fake)) {} }
        catch(Exception error) { modeFailed=error.Message.Contains("CapSet 0x8101") && error.Message.Contains("-127"); }
        Assert(modeFailed,"must not swallow a failure from an advertised controller-mode capability");
        Assert(callbacks.Count==0,"failed module initialization must close opened objects");
        Console.WriteLine("Type0016 ABI + mock discovery/connect/live-view/capture/reconnect-boundary tests passed");
    }
}
