#include "AudioRouting.h"
#include <iostream>
#include <cstdlib>

using namespace pulsefx::windows;

void check(bool value, const char* message) {
    if (!value) { std::cerr << message << '\n'; std::exit(1); }
}

int main() {
    const AudioDeviceInfo native{L"native", L"PulseFX Output", false, true, false};
    const AudioDeviceInfo external{L"cable", L"Virtual Cable", true, true, true};
    const AudioDeviceInfo speaker{L"speaker", L"Speakers", false, false, false};
    const AudioDeviceInfo headset{L"headset", L"Headset", true, false, false};
    check(selectSource({native, speaker}, false) == L"native", "native selection");
    check(selectSource({native, external, speaker}, true) == L"cable", "external override");
    check(selectSource({native, speaker}, true).empty(), "no native fallback for missing external");
    auto duplicate = external; duplicate.id = L"duplicate";
    check(selectSource({external, duplicate, speaker}, true).empty(), "ambiguous external source");
    check(selectSource({speaker}, false).empty(), "never capture physical default automatically");
    check(selectPhysicalOutput({native, external, speaker}, L"cable") == L"speaker", "exclude source even when preferred");
    check(selectPhysicalOutput({native, external}, L"native").empty(), "no feedback sink");
    check(selectPhysicalOutput({speaker, headset}, L"") == L"headset", "follow physical default");
    check(selectPhysicalOutput({speaker, headset}, L"speaker") == L"speaker", "honor explicit physical sink");
    check(selectPhysicalOutput({speaker, headset}, L"missing") == L"headset", "fallback on unplug");
}
