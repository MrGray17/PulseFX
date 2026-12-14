#pragma once

#include <string>
#include <vector>

namespace pulsefx::windows {

struct AudioDeviceInfo {
    std::wstring id;
    std::wstring name;
    bool isDefault{false};
    bool isPulseFx{false};
    bool isExternalSource{false};
    bool isVirtualTransport{false};
    bool isConsoleDefault{false};
    bool isCommunicationsDefault{false};
};

inline std::wstring selectSource(const std::vector<AudioDeviceInfo>& devices, bool externalConfigured) {
    std::wstring result;
    for (const auto& device : devices) {
        const bool matches = externalConfigured ? device.isExternalSource : device.isPulseFx;
        if (!matches || device.id.empty()) continue;
        // Ambiguous names must never silently route the wrong endpoint.
        if (!result.empty()) return {};
        result = device.id;
    }
    return result;
}

inline std::wstring selectPhysicalOutput(const std::vector<AudioDeviceInfo>& devices,
                                         const std::wstring& preferredId,
                                         const std::wstring& fallbackId = {}) {
    const auto usable = [](const AudioDeviceInfo& device) {
        return !device.id.empty() && !device.isPulseFx && !device.isExternalSource && !device.isVirtualTransport;
    };
    if (!preferredId.empty()) {
        for (const auto& device : devices)
            if (usable(device) && device.id == preferredId) return device.id;
    }
    for (const auto& device : devices)
        if (usable(device) && device.isDefault) return device.id;
    for (const auto& device : devices)
        if (usable(device) && device.isConsoleDefault) return device.id;
    for (const auto& device : devices)
        if (usable(device) && device.isCommunicationsDefault) return device.id;
    for (const auto& device : devices)
        if (usable(device) && device.id == fallbackId) return device.id;
    for (const auto& device : devices)
        if (usable(device)) return device.id;
    return {};
}

} // namespace pulsefx::windows
