#include "pulsefx/BassEnhancer.h"
#include <algorithm>

namespace pulsefx {
namespace {
constexpr float kShelfFrequencyHz = 92.0f;
constexpr float kShelfSlope = 0.75f;
constexpr float kMaximumBoostDb = 5.5f;
}

void BassEnhancer::prepare(float sampleRate) noexcept {
    sampleRate_ = std::clamp(sampleRate, 8000.0f, 384000.0f);
    setAmount(amount_);
}

void BassEnhancer::setAmount(float amount) noexcept {
    amount_ = std::clamp(amount, 0.0f, 1.0f);
    const float gainDb = amount_ * kMaximumBoostDb;
    leftShelf_.setLowShelf(sampleRate_, kShelfFrequencyHz, kShelfSlope, gainDb);
    rightShelf_.setLowShelf(sampleRate_, kShelfFrequencyHz, kShelfSlope, gainDb);
}

void BassEnhancer::reset() noexcept {
    leftShelf_.reset();
    rightShelf_.reset();
}

void BassEnhancer::processStereo(float& left, float& right) noexcept {
    left = leftShelf_.process(left);
    right = rightShelf_.process(right);
}

} // namespace pulsefx
