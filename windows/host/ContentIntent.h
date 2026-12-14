#pragma once
#include "pulsefx/AdaptiveSignature.h"
#include <string>
#include <vector>
namespace pulsefx::windows {
inline const char* contentName(ContentClass content) noexcept {
    switch (content) {
        case ContentClass::Music: return "music";
        case ContentClass::Movie: return "movie";
        case ContentClass::Game: return "game";
        case ContentClass::Voice: return "voice";
        default: return "general";
    }
}
inline ContentClass executableIntent(std::wstring name) {
    for (auto& c : name) if (c >= L'A' && c <= L'Z') c = static_cast<wchar_t>(c + L'a' - L'A');
    if (name == L"spotify.exe" || name == L"foobar2000.exe" ||
        name == L"musicbee.exe" || name == L"tidal.exe") return ContentClass::Music;
    if (name == L"mpc-hc64.exe" || name == L"mpc-hc.exe" || name == L"mpc-be64.exe") return ContentClass::Movie;
    if (name == L"teams.exe" || name == L"ms-teams.exe" ||
        name == L"zoom.exe" || name == L"webex.exe") return ContentClass::Voice;
    return ContentClass::General;
}
// WASAPI supplies a shared mix, not independent per-application streams.
inline ContentClass inferMixedContent(const std::vector<std::wstring>& activeExecutables) {
    if (activeExecutables.empty()) return ContentClass::General;
    const auto first = executableIntent(activeExecutables.front());
    for (const auto& name : activeExecutables)
        if (executableIntent(name) != first) return ContentClass::General;
    return first;
}
} // namespace pulsefx::windows
