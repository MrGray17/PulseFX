#ifdef _WIN32
#include "BackgroundHost.h"
#include <stdexcept>

namespace bg = pulsefx::windows::background;
using pulsefx::windows::parseHostCommand;
void require(bool value, const char* message) {
    if (!value) throw std::runtime_error(message);
}
int main() {
    const auto path = std::filesystem::temp_directory_path() /
        (L"pulsefx-journal-test-" + std::to_wstring(GetCurrentProcessId()) + L"-" + std::to_wstring(GetTickCount64()));
    bg::Journal journal(path);
    const auto remember = [&](const std::string& line) { journal.remember(bg::journalKey(parseHostCommand(line)), line); };
    remember("scene_clear");
    for (int i = 0; i < 128; ++i) remember("scene_set app" + std::to_string(i) + ".exe music false 60");
    remember("spatial_calibration true 1.05 1 0.9 -0.5");
    remember("signature_strength 0.8");
    remember("content music");
    remember("content_intent auto");
    remember("source native");
    remember("headphone_profile_named catalog/model Model revision -4 1 PK 1000 1 -2");
    remember("engine_ready 1");
    remember("mode signature");
    require(journal.persist(), "journal write failed");
    bg::Journal restored(path);
    std::vector<std::string> commands;
    restored.restore([&](const auto& c) { commands.push_back(c.name); return "{\"ok\":true}"; });
    require(commands.size() == 136, "full scene/calibration state did not restore");
    require(restored.snapshot() == journal.snapshot(), "persisted journal changed order or values");
    require(commands.back() == "mode", "mode ordering was lost");
    remember("scene_remove APP0.EXE");
    require(journal.snapshot().find("app0.exe") == std::string::npos, "removed rule remained in journal");
    remember("scene_clear");
    require(journal.snapshot().find("scene_set") == std::string::npos, "cleared rules remained in journal");
    require(journal.persist(), "cleared journal write failed");
    std::filesystem::remove(path);
    require(bg::journalKey(parseHostCommand("status")).empty(), "queries should not be persisted");
    require(bg::journalKey(parseHostCommand("eq 31 2")).empty(), "invalid EQ index accepted");
    require(bg::journalKey(parseHostCommand("eq 0 2")) == "eq:0", "valid EQ not indexed");
}
#endif
