#pragma once
#ifdef _WIN32
#include "HostProtocol.h"
#include "pulsefx/ScenePolicy.h"
#include <Windows.h>
#include <sddl.h>
#include <shlobj.h>
#include <algorithm>
#include <filesystem>
#include <fstream>
#include <functional>
#include <iostream>
#include <iterator>
#include <utility>
#include <string>
#include <vector>

namespace pulsefx::windows {
namespace background {
constexpr DWORD kMaxRequest = 64 * 1024;
constexpr DWORD kMaxReply = 512 * 1024;
constexpr DWORD kDeadline = 12000;

struct Handle {
    HANDLE value = INVALID_HANDLE_VALUE;
    explicit Handle(HANDLE h = INVALID_HANDLE_VALUE) : value(h) {}
    ~Handle() { if (valid()) CloseHandle(value); }
    Handle(const Handle&) = delete;
    Handle& operator=(const Handle&) = delete;
    bool valid() const { return value != INVALID_HANDLE_VALUE && value != nullptr; }
};
struct Security {
    PSECURITY_DESCRIPTOR descriptor = nullptr;
    SECURITY_ATTRIBUTES attributes{sizeof(SECURITY_ATTRIBUTES), nullptr, FALSE};
    std::wstring sid;
    Security() {
        Handle token;
        if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token.value)) return;
        DWORD size = 0;
        GetTokenInformation(token.value, TokenUser, nullptr, 0, &size);
        if (!size) return;
        std::vector<BYTE> storage(size);
        if (!GetTokenInformation(token.value, TokenUser, storage.data(), size, &size)) return;
        LPWSTR text = nullptr;
        if (!ConvertSidToStringSidW(reinterpret_cast<TOKEN_USER*>(storage.data())->User.Sid, &text)) return;
        sid = text; LocalFree(text);
        // No Everyone, network users, or other local accounts. Same-user
        // applications and SYSTEM remain within the user's trust boundary.
        const auto sddl = L"D:P(A;;GA;;;SY)(A;;GA;;;" + sid + L")";
        if (ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.c_str(), SDDL_REVISION_1, &descriptor, nullptr))
            attributes.lpSecurityDescriptor = descriptor;
    }
    ~Security() { if (descriptor) LocalFree(descriptor); }
    bool valid() const { return descriptor != nullptr; }
    std::wstring pipeName() const {
        DWORD session = 0;
        ProcessIdToSessionId(GetCurrentProcessId(), &session);
        return L"\\\\.\\pipe\\PulseFX.engine.v1." + sid + L"." + std::to_wstring(session);
    }
    std::wstring mutexName(const wchar_t* suffix) const {
        return L"Global\\PulseFX.engine.v1." + sid + suffix;
    }
};
inline std::filesystem::path journalPath() {
    // Dedicated CI/development state location; never accepted over IPC.
    const DWORD length=GetEnvironmentVariableW(L"PULSEFX_ENGINE_STATE_FILE",nullptr,0);
    if(length && length<32768) {
        std::wstring value(length,L'\0');
        const auto copied=GetEnvironmentVariableW(L"PULSEFX_ENGINE_STATE_FILE",value.data(),length);
        if(copied && copied<length) {value.resize(copied);return std::filesystem::path(value);}
    }
    PWSTR root = nullptr;
    if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, KF_FLAG_CREATE, nullptr, &root))) return {};
    auto result = std::filesystem::path(root) / L"PulseFX" / L"engine-v1.commands";
    CoTaskMemFree(root);
    return result;
}
inline std::string journalKey(const HostCommand& command) {
    const auto& n = command.name;
    if (n == "headphone_profile_named") return "headphone_profile";
    if (n == "scene_set" || n == "scene_remove") {
        if (command.args.empty()) return "";
        return "scene:" + normalizeSceneProcessKey(command.args[0]);
    }
    if (n == "content") return "content_intent";
    if (n == "low_latency") return "interactive";
    if (n == "eq") {
        if(command.args.size()!=2) return "";
        try {
            size_t used=0;
            const auto band=std::stoul(command.args[0],&used);
            if(used!=command.args[0].size() || band>=31) return "";
            return "eq:"+std::to_string(band);
        } catch(...) { return ""; }
    }
    static const std::vector<std::string> names{
        "mode","source","output","enabled","night","headphone_enable","headphone_profile","preamp",
        "bass","clarity","fidelity","spatial","surround","ambience","dynamics","pitch",
        "speaker_gains","content_intent","interactive","spatial_tuning",
        "signature_strength","scene_enable","scene_clear","spatial_calibration","engine_ready"};
    return std::find(names.begin(), names.end(), n) != names.end() ? n : "";
}
inline bool acknowledged(const std::string& response) {
    return response.find("\"ok\":true") != std::string::npos;
}
class Journal {
    std::filesystem::path path_;
    std::vector<std::pair<std::string,std::string>> entries_;
public:
    explicit Journal(std::filesystem::path path) : path_(std::move(path)) {}
    template<class Apply> void restore(Apply apply) {
        if (path_.empty()) return;
        std::error_code ec;
        const auto size = std::filesystem::file_size(path_, ec);
        if (ec || size > 1024*1024) return;
        std::ifstream file(path_, std::ios::binary);
        std::string line;
        while (entries_.size() < 192 && std::getline(file,line)) {
            if (line.size() > kMaxRequest) continue;
            const auto command = parseHostCommand(line);
            const auto key = journalKey(command);
            if (key.empty()) continue;
            const auto response = apply(command);
            // Keep a preferred output even if temporarily disconnected.
            if (acknowledged(response) || command.name == "output") remember(key,line);
        }
    }
    void remember(const std::string& key,const std::string& line) {
        const auto command = parseHostCommand(line);
        if (command.name == "scene_clear")
            std::erase_if(entries_, [](const auto& entry) { return entry.first.starts_with("scene:"); });
        std::erase_if(entries_, [&](const auto& entry){return entry.first == key;});
        if (command.name == "scene_remove") return;
        entries_.emplace_back(key,line);
    }
    bool persist() const {
        if (path_.empty()) return false;
        std::error_code ec;
        std::filesystem::create_directories(path_.parent_path(),ec);
        if (ec) return false;
        auto temp=path_; temp += L".tmp";
        {
            std::ofstream out(temp,std::ios::binary|std::ios::trunc);
            for (const auto& entry: entries_) out << entry.second << '\n';
            out.flush();
            if (!out) return false;
        }
        return MoveFileExW(temp.c_str(),path_.c_str(),MOVEFILE_REPLACE_EXISTING|MOVEFILE_WRITE_THROUGH)!=FALSE;
    }
    std::string snapshot() const {
        std::string result = "{\"type\":\"daemon_state\",\"ok\":true,\"commands\":[";
        bool comma=false;
        for (const auto& entry:entries_) {
            const auto c=parseHostCommand(entry.second);
            if (comma) result += ',';
            comma=true;
            result += "{\"name\":\""+jsonEscape(c.name)+"\",\"args\":[";
            for (size_t i=0;i<c.args.size();++i) {
                if(i) result+=',';
                result+="\""+jsonEscape(c.args[i])+"\"";
            }
            result+="]}";
        }
        return result+"]}";
    }
};
inline std::string error(const char* message) {
    return "{\"type\":\"error\",\"ok\":false,\"error\":\""+jsonEscape(message)+"\"}";
}
inline bool receiveLine(HANDLE pipe,std::string& line) {
    const auto deadline=GetTickCount64()+kDeadline;
    char chunk[4096];
    while(GetTickCount64()<deadline) {
        DWORD count=0;
        if(!ReadFile(pipe,chunk,sizeof(chunk),&count,nullptr)) {
            const auto code=GetLastError();
            if(code!=ERROR_NO_DATA && code!=ERROR_PIPE_LISTENING) return false;
        }
        if(count) {
            line.append(chunk,count);
            if(line.size()>kMaxRequest) return false;
            const auto end=line.find('\n');
            if(end!=std::string::npos) {
                if(end+1!=line.size()) return false; // exactly one command per connection
                line.resize(end);
                if(!line.empty() && line.back()=='\r') line.pop_back();
                return line.find('\0')==std::string::npos;
            }
        } else Sleep(10);
    }
    return false;
}
inline void sendReply(HANDLE pipe,std::string response) {
    if(response.size()>kMaxReply) response=error("response too large");
    response+='\n';
    const auto deadline=GetTickCount64()+kDeadline;
    size_t offset=0;
    while(offset<response.size() && GetTickCount64()<deadline) {
        DWORD sent=0;
        if(!WriteFile(pipe,response.data()+offset,static_cast<DWORD>(response.size()-offset),&sent,nullptr)) {
            if(GetLastError()!=ERROR_NO_DATA) break;
        }
        offset+=sent;
        if(!sent) Sleep(10);
    }
    // The client closes after consuming its newline. Disconnecting immediately
    // would discard unread data; never block indefinitely on a stalled client.
    const auto closeDeadline=GetTickCount64()+1000;
    while(GetTickCount64()<closeDeadline) {
        DWORD available=0;
        if(!PeekNamedPipe(pipe,nullptr,0,nullptr,&available,nullptr)) break;
        Sleep(10);
    }
}
template<class Host> int serve(Host& host,Security& security) {
    Handle mutex(CreateMutexW(&security.attributes,FALSE,security.mutexName(L".worker").c_str()));
    if(!mutex.valid() || GetLastError()==ERROR_ALREADY_EXISTS) return 0;
    Handle pipe(CreateNamedPipeW(security.pipeName().c_str(),
        PIPE_ACCESS_DUPLEX|FILE_FLAG_FIRST_PIPE_INSTANCE,
        PIPE_TYPE_BYTE|PIPE_READMODE_BYTE|PIPE_NOWAIT|PIPE_REJECT_REMOTE_CLIENTS,
        1,kMaxReply,kMaxRequest,0,&security.attributes));
    if(!pipe.valid()) return 2;
    Journal journal(journalPath());
    host.setRestoringState(true);
    journal.restore([&](const HostCommand& c){return host.handle(c);});
    host.setRestoringState(false);
    host.start();
    while(!host.shouldStop()) {
        if(!ConnectNamedPipe(pipe.value,nullptr)) {
            const auto code=GetLastError();
            if(code==ERROR_PIPE_LISTENING || code==ERROR_NO_DATA) { 
                if(code==ERROR_NO_DATA) DisconnectNamedPipe(pipe.value);
                Sleep(15); continue;
            }
            if(code!=ERROR_PIPE_CONNECTED) { host.stop(); return 3; }
        }
        std::string line;
        if(receiveLine(pipe.value,line)) {
            const auto command=parseHostCommand(line);
            auto result=command.name=="daemon_state" ? journal.snapshot() : host.handle(command);
            const auto key=journalKey(command);
            if(!key.empty() && acknowledged(result)) {
                journal.remember(key,line);
                if(!journal.persist()) result=error("control applied but could not persist engine state");
            }
            sendReply(pipe.value,std::move(result));
        }
        DisconnectNamedPipe(pipe.value);
    }
    host.stop();
    return 0;
}
inline bool engineStopped(Security& security) {
    for(const auto* suffix:{L".worker",L".supervisor"}) {
        Handle mutex(OpenMutexW(SYNCHRONIZE,FALSE,security.mutexName(suffix).c_str()));
        if(mutex.valid() || GetLastError()!=ERROR_FILE_NOT_FOUND) return false;
    }
    return true;
}
inline int supervise(Security& security) {
    Handle mutex(CreateMutexW(&security.attributes,FALSE,security.mutexName(L".supervisor").c_str()));
    if(!mutex.valid() || GetLastError()==ERROR_ALREADY_EXISTS) return 0;
    std::wstring executable(32768,L'\0');
    const DWORD length=GetModuleFileNameW(nullptr,executable.data(),static_cast<DWORD>(executable.size()));
    if(!length || length>=executable.size()) return 2;
    executable.resize(length);
    FreeConsole(); // the login-launched native supervisor must not retain a console window
    DWORD delay=500;
    for(;;) {
        Handle process;
        // Adopt a surviving orphan instead of launching a duplicate worker and
        // mistaking its normal exit for an intentional engine shutdown.
        {
            Handle pipe(CreateFileW(security.pipeName().c_str(),GENERIC_READ|GENERIC_WRITE,
                0,nullptr,OPEN_EXISTING,0,nullptr));
            ULONG pid=0;
            if(pipe.valid() && GetNamedPipeServerProcessId(pipe.value,&pid))
                process.value=OpenProcess(SYNCHRONIZE|PROCESS_QUERY_LIMITED_INFORMATION,FALSE,pid);
        }
        if(!process.valid()) {
            Handle worker(OpenMutexW(SYNCHRONIZE,FALSE,security.mutexName(L".worker").c_str()));
            if(worker.valid()) { Sleep(100); continue; } // worker starting or serving another client
            std::wstring line=L"\""+executable+L"\" --daemon";
            STARTUPINFOW startup{}; startup.cb=sizeof(startup);
            PROCESS_INFORMATION info{};
            if(!CreateProcessW(executable.c_str(),line.data(),nullptr,nullptr,FALSE,CREATE_NO_WINDOW,
                nullptr,nullptr,&startup,&info)) return 3;
            process.value=info.hProcess;
            CloseHandle(info.hThread);
        }
        const auto began=GetTickCount64();
        WaitForSingleObject(process.value,INFINITE);
        DWORD code=1;
        if(!GetExitCodeProcess(process.value,&code)) return 4;
        if(code==0) return 0; // authenticated, intentional stop or already-running worker
        if(GetTickCount64()-began>30000) delay=500;
        Sleep(delay);
        delay=std::min<DWORD>(delay*2,8000);
    }
}
} // namespace background
} // namespace pulsefx::windows
#endif
