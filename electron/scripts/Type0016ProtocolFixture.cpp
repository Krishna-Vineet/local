// Test-only native module, independently authored. No Nikon code/binaries.
// Exercises the real PowerShell -> C# -> native ABI and redirected JSON transport.
#include <stdint.h>
#include <string.h>
#pragma pack(push,2)
struct Object { uint32_t type, id; void *client, *module; };
struct Enum { uint32_t type, elements, value, def; int16_t bytes; void *data; };
#pragma pack(pop)
extern "C" __declspec(dllexport) int __stdcall MAIDEntryPoint(
    Object *obj, uint32_t command, uint32_t cap, uint32_t type,
    void *data, void *complete, void *reference) {
    if (command == 0 || command == 2) return 0;
    if (command == 1) {
        Object *child = static_cast<Object*>(data);
        child->type = obj ? obj->type + 1 : 1;
        child->id = cap;
        return 0;
    }
    if (command == 3) { *static_cast<uint32_t*>(data) = 1; return 0; }
    if (command == 4) {
        memset(data, 0, 272);
        static_cast<uint32_t*>(data)[0] = 3; // EventProc
        static_cast<uint32_t*>(data)[3] = 4; // Set supported
        return 0;
    }
    // Real revisions may omit ModuleMode. Reject all unadvertised writes instead
    // of permissively accepting them, so the original startup bug is reproduced.
    if (command == 6) return cap == 3 && type == 13 ? 0 : -127;
    if (command == 7 && cap == 7) {
        Enum *children = static_cast<Enum*>(data);
        memset(children, 0, sizeof(Enum));
        children->type = 2; children->bytes = 4;
        return 0; // No real camera attached to the fixture.
    }
    return -127;
}
