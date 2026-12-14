#ifdef _WIN32
#include "AudioDeviceCatalog.h"
#include "AudioSessionMixer.h"
#include "HostProtocol.h"
#include <Windows.h>
#include <Audioclient.h>
#include <Mmdeviceapi.h>
#include <wrl/client.h>
#include <iostream>

// Read-only routing/format inspection. Clients are initialized only to inspect
// their allocated capacities; no stream is started and no audio is generated.
int main() {
    using namespace pulsefx::windows;
    using Microsoft::WRL::ComPtr;
    const auto com=CoInitializeEx(nullptr,COINIT_MULTITHREADED);
    if(FAILED(com))return 1;
    {
        ComPtr<IMMDeviceEnumerator> enumerator;
        if(FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_ALL,IID_PPV_ARGS(&enumerator))))return 2;
        for(const auto& device:enumerateRenderDevices()) {
            std::cout<<"{\"name\":\""<<jsonEscape(utf8FromWide(device.name))<<"\",\"default\":"<<(device.isDefault?"true":"false")
                <<",\"sessions\":[";
            bool first=true;
            for(const auto& session:enumerateAudioSessions(device.id)) {
                if(!session.active)continue;
                if(!first)std::cout<<',';first=false;
                std::cout<<"{\"pid\":"<<session.processId<<",\"process\":\""<<jsonEscape(utf8FromWide(session.processName))
                    <<"\",\"muted\":"<<(session.muted?"true":"false")<<",\"volume\":"<<session.volume
                    <<",\"peak\":"<<(session.meterAvailable?std::to_string(session.peak):"null")<<'}';
            }
            std::cout<<']';
            ComPtr<IMMDevice> endpoint;ComPtr<IAudioClient> client;
            HRESULT hr=enumerator->GetDevice(device.id.c_str(),&endpoint);
            if(SUCCEEDED(hr))hr=endpoint->Activate(__uuidof(IAudioClient),CLSCTX_ALL,nullptr,reinterpret_cast<void**>(client.GetAddressOf()));
            REFERENCE_TIME normal=0,minimum=0;
            if(SUCCEEDED(hr))hr=client->GetDevicePeriod(&normal,&minimum);
            WAVEFORMATEX format{};format.wFormatTag=WAVE_FORMAT_IEEE_FLOAT;format.nChannels=2;format.nSamplesPerSec=48000;
            format.wBitsPerSample=32;format.nBlockAlign=8;format.nAvgBytesPerSec=384000;
            if(SUCCEEDED(hr))hr=client->Initialize(AUDCLNT_SHAREMODE_SHARED,AUDCLNT_STREAMFLAGS_EVENTCALLBACK|
                AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM|AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY|AUDCLNT_STREAMFLAGS_RATEADJUST,
                0,0,&format,nullptr);
            UINT32 capacity=0;if(SUCCEEDED(hr))hr=client->GetBufferSize(&capacity);
            std::cout<<",\"inspectionHresult\":"<<hr<<",\"periodMs\":"<<normal/10000.0
                <<",\"minimumPeriodMs\":"<<minimum/10000.0<<",\"allocatedRenderFrames\":"<<capacity<<"}\n";
        }
    }
    CoUninitialize();
}
#endif
