#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace pulsefx {

class FirConvolver {
public:
    // 256 taps is enough for many measured HRIR sets while remaining small
    // enough for the current direct-convolution implementation. Long HRIRs
    // will move to partitioned convolution in a later optimization pass.
    static constexpr std::size_t kMaxTaps = 256;

    void setImpulse(const float* impulse, std::size_t taps) noexcept {
        const auto count = std::clamp<std::size_t>(taps, 1, kMaxTaps);
        taps_ = 0;
        coefficients_.fill(0.0f);
        for (std::size_t i = 0; i < count; ++i) {
            const float value = impulse ? impulse[i] : (i == 0 ? 1.0f : 0.0f);
            // Analytic HRIRs contain many exactly zero taps. Compact them once
            // when loading the profile; preserve coefficient accumulation order.
            if (std::isfinite(value) && value != 0.0f) {
                coefficients_[taps_] = value;
                offsets_[taps_++] = static_cast<std::uint8_t>(i);
            }
        }
        reset();
    }

    void reset() noexcept {
        history_.fill(0.0f);
        writeIndex_ = 0;
    }

    float process(float input) noexcept {
        history_[writeIndex_] = std::isfinite(input) ? input : 0.0f;
        float output = 0.0f;
        for (std::size_t tap = 0; tap < taps_; ++tap) {
            const auto index = (writeIndex_ + kMaxTaps - offsets_[tap]) & (kMaxTaps - 1);
            output += coefficients_[tap] * history_[index];
        }
        writeIndex_ = (writeIndex_ + 1) % kMaxTaps;
        return std::isfinite(output) ? output : 0.0f;
    }

private:
    std::array<float, kMaxTaps> coefficients_{};
    static_assert(kMaxTaps == 256);
    std::array<std::uint8_t, kMaxTaps> offsets_{};
    std::array<float, kMaxTaps> history_{};
    std::size_t taps_{1};
    std::size_t writeIndex_{0};
};

} // namespace pulsefx
