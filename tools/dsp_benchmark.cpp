#include "PulseFxApoBridge.h"
#include "pulsefx/SignatureControls.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <numbers>
#include <vector>

// Offline throughput probe. Deadline overruns here are scheduling observations,
// never reported as WASAPI dropouts or end-to-end device latency.
int main(int argc, char** argv) {
    const double seconds = argc > 1 ? std::atof(argv[1]) : 10.0;
    if (!std::isfinite(seconds) || seconds < 1 || seconds > 600) return 64;
    constexpr float rate = 48000;
    constexpr std::size_t block = 256;
    const auto count = static_cast<std::size_t>(seconds * rate / block);
    std::cout << "{\"sampleRate\":48000,\"blockFrames\":256,\"offline\":true,\"scenarios\":[";
    bool first = true;
    for (const auto channels : {2u, 6u, 8u}) {
        for (bool pitch : {false, true}) {
            pulsefx::windows::ApoProcessorBridge bridge;
            if (!bridge.prepare(rate, channels)) return 1;
            pulsefx::windows::ApoControlState control;
            control.processor = pulsefx::compileSignatureControls({}, {}).processor;
            control.processor.pitchSemitones = pitch ? 3.0f : 0.0f;
            bridge.applyControlState(control);
            std::vector<float> input(block * channels), output(block * 2);
            std::vector<double> times;
            times.reserve(count);
            double checksum = 0, totalUs = 0;
            std::size_t overruns = 0;
            for (std::size_t i = 0; i < count + 200; ++i) {
                for (std::size_t f = 0; f < block; ++f) {
                    const double t = static_cast<double>(i * block + f) / rate;
                    for (unsigned c = 0; c < channels; ++c)
                        input[f * channels + c] = static_cast<float>(0.07 * std::sin(2 * std::numbers::pi * (173 + 137 * c) * t)
                            + 0.03 * std::sin(2 * std::numbers::pi * 61 * t));
                }
                const auto start = std::chrono::steady_clock::now();
                bridge.processToStereo(input.data(), output.data(), block);
                const double us = std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - start).count();
                for (float sample : output) {
                    if (!std::isfinite(sample) || std::abs(sample) > 1.0f) return 2;
                    checksum += sample * sample;
                }
                if (i < 200) continue;
                times.push_back(us);
                totalUs += us;
                if (us > 1e6 * block / rate) ++overruns;
            }
            std::sort(times.begin(), times.end());
            const auto percentile = [&](double q) { return times[static_cast<std::size_t>(q * (times.size() - 1))]; };
            if (!first) std::cout << ',';
            first = false;
            std::cout << std::fixed << std::setprecision(3)
                << "{\"channels\":" << channels << ",\"pitch\":" << (pitch ? "true" : "false")
                << ",\"blocks\":" << count << ",\"meanUs\":" << totalUs / count
                << ",\"p50Us\":" << percentile(.5) << ",\"p95Us\":" << percentile(.95)
                << ",\"p99Us\":" << percentile(.99) << ",\"maxUs\":" << times.back()
                << ",\"offlineDeadlineOverruns\":" << overruns
                << ",\"processingTimePercentOfAudio\":" << 100 * totalUs / (count * block / rate * 1e6)
                << ",\"declaredDspLatencyFrames\":" << bridge.latencyFrames()
                << ",\"checksum\":" << checksum << '}';
        }
    }
    std::cout << "]}\n";
}
