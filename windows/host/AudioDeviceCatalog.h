#pragma once

#ifdef _WIN32

#include "AudioRouting.h"
#include <cstdint>
#include <string>
#include <vector>

namespace pulsefx::windows {



std::vector<AudioDeviceInfo> enumerateRenderDevices();
std::wstring defaultRenderDeviceId();
bool safeToStopVirtualRelay();
std::wstring findPulseFxOutputId();
bool hasConfiguredExternalSource();
std::wstring configuredExternalSourceName();
// Called only while the host control mutex is held, outside the audio worker.
void configureExternalSourceName(const std::wstring& name);
std::wstring choosePhysicalOutputId(const std::wstring& preferredId = {}, const std::wstring& fallbackId = {});
float endpointVolumeScalar(const std::wstring& deviceId, float fallback = 0.5f) noexcept;
// Returns the endpoint's current shared-mode mix sample rate, or 0 when the
// device/format cannot be resolved. Callers must fail open rather than guess.
std::uint32_t renderDeviceSampleRate(const std::wstring& deviceId) noexcept;
std::string utf8FromWide(const std::wstring& value);
std::wstring wideFromUtf8(const std::string& value);

} // namespace pulsefx::windows

#endif // _WIN32
