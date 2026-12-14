#ifdef _WIN32
#include <Windows.h>
#include <Audioclient.h>
#include <Mmdeviceapi.h>
#include <ks.h>
#include <ksmedia.h>
#include <wrl/client.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <numbers>
#include <stdexcept>
#include <string>
#include <vector>

using Microsoft::WRL::ComPtr;
namespace {
void check(HRESULT hr,const char* action) {
    if(FAILED(hr)) throw std::runtime_error(std::string(action)+" HRESULT="+std::to_string(hr));
}
struct Event { HANDLE value=CreateEventW(nullptr,FALSE,FALSE,nullptr); ~Event(){if(value)CloseHandle(value);} };
struct Format { WAVEFORMATEX* value=nullptr; ~Format(){if(value)CoTaskMemFree(value);} };
struct Apartment {
    HRESULT result=CoInitializeEx(nullptr,COINIT_MULTITHREADED);
    ~Apartment(){if(SUCCEEDED(result))CoUninitialize();}
};
void writeWav(const std::filesystem::path& file,const std::vector<float>& audio,DWORD rate) {
    std::ofstream out(file,std::ios::binary);
    const auto u16=[&](std::uint16_t v){out.write(reinterpret_cast<const char*>(&v),2);};
    const auto u32=[&](std::uint32_t v){out.write(reinterpret_cast<const char*>(&v),4);};
    const auto bytes=static_cast<std::uint32_t>(audio.size()*3);
    out.write("RIFF",4);u32(36+bytes);out.write("WAVEfmt ",8);u32(16);u16(1);u16(2);
    u32(rate);u32(rate*6);u16(6);u16(24);out.write("data",4);u32(bytes);
    for(float x:audio) {
        const auto sample=static_cast<std::int32_t>(std::lround(std::clamp(x,-1.0f,1.0f)*8388607));
        const char raw[3]{static_cast<char>(sample),static_cast<char>(sample>>8),static_cast<char>(sample>>16)};
        out.write(raw,3);
    }
    if(!out) throw std::runtime_error("Could not write probe WAV");
}
}

// Renders a deterministic quiet probe to one explicit playback endpoint and
// captures another endpoint's digital loopback. No microphone is opened and
// Windows defaults/volumes are never changed. A '-' output directory streams
// without retaining WAV data for long continuity tests.
int wmain(int argc,wchar_t** argv) {
    if(argc!=6 || std::wstring(argv[5])!=L"--allow-test-sound") {
        std::cerr<<"Audible probe is disabled by default. Remove earphones and explicitly authorize test sound before using: pulsefx_wasapi_probe RENDER_ID CAPTURE_ID SECONDS OUTPUT_DIR_OR_DASH --allow-test-sound\n";
        return 64;
    }
    Apartment apartment;
    ComPtr<IAudioClient> render,capture;
    try {
        const double seconds=std::stod(argv[3]);
        const bool record=std::wstring(argv[4])!=L"-";
        if(!std::isfinite(seconds)||seconds<2||seconds>(record?120:7200))return 64;
        check(apartment.result,"COM");
        ComPtr<IMMDeviceEnumerator> enumerator;ComPtr<IMMDevice> source,destination;
        check(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_ALL,IID_PPV_ARGS(&enumerator)),"Enumerator");
        check(enumerator->GetDevice(argv[1],&source),"Render endpoint");
        check(enumerator->GetDevice(argv[2],&destination),"Capture endpoint");
        check(source->Activate(__uuidof(IAudioClient),CLSCTX_ALL,nullptr,reinterpret_cast<void**>(render.GetAddressOf())),"Render activation");
        check(destination->Activate(__uuidof(IAudioClient),CLSCTX_ALL,nullptr,reinterpret_cast<void**>(capture.GetAddressOf())),"Capture activation");
        Format format;check(capture->GetMixFormat(&format.value),"Capture format");
        const auto* f=format.value;
        bool floating=f->wFormatTag==WAVE_FORMAT_IEEE_FLOAT;
        if(f->wFormatTag==WAVE_FORMAT_EXTENSIBLE && f->cbSize>=22)
            floating=IsEqualGUID(reinterpret_cast<const WAVEFORMATEXTENSIBLE*>(f)->SubFormat,KSDATAFORMAT_SUBTYPE_IEEE_FLOAT)!=FALSE;
        if(f->nChannels!=2 || !(floating&&f->wBitsPerSample==32))
            throw std::runtime_error("Probe capture requires stereo float32 mix format; no implicit reinterpretation");
        WAVEFORMATEX rf{};rf.wFormatTag=WAVE_FORMAT_IEEE_FLOAT;rf.nChannels=2;rf.nSamplesPerSec=48000;
        rf.wBitsPerSample=32;rf.nBlockAlign=8;rf.nAvgBytesPerSec=384000;
        Event renderEvent,captureEvent;
        if(!renderEvent.value||!captureEvent.value)throw std::runtime_error("Event creation failed");
        check(render->Initialize(AUDCLNT_SHAREMODE_SHARED,AUDCLNT_STREAMFLAGS_EVENTCALLBACK|AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM|AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,0,0,&rf,nullptr),"Render initialize");
        check(capture->Initialize(AUDCLNT_SHAREMODE_SHARED,AUDCLNT_STREAMFLAGS_LOOPBACK|AUDCLNT_STREAMFLAGS_EVENTCALLBACK,0,0,f,nullptr),"Loopback initialize");
        check(render->SetEventHandle(renderEvent.value),"Render event");
        check(capture->SetEventHandle(captureEvent.value),"Capture event");
        ComPtr<IAudioRenderClient> writer;ComPtr<IAudioCaptureClient> reader;
        check(render->GetService(IID_PPV_ARGS(&writer)),"Render service");
        check(capture->GetService(IID_PPV_ARGS(&reader)),"Capture service");
        UINT32 capacity=0;check(render->GetBufferSize(&capacity),"Render buffer");
        const auto total=static_cast<std::uint64_t>(seconds*48000);
        std::vector<float> stimulus,recorded;
        if(record){stimulus.reserve(static_cast<std::size_t>(total)*2);recorded.reserve(static_cast<std::size_t>((seconds+1)*f->nSamplesPerSec)*2);}
        std::uint64_t rendered=0,captured=0,flagsCount=0,positionGaps=0,previousEnd=0,nonfinite=0,clipped=0;
        bool havePosition=false;
        double energy=0;float peak=0;
        std::uint32_t random=0x50554658;
        float noise=0;
        const auto fill=[&](UINT32 count) {
            BYTE* bytes=nullptr;check(writer->GetBuffer(count,&bytes),"Render acquire");
            auto* data=reinterpret_cast<float*>(bytes);
            for(UINT32 i=0;i<count;++i) {
                const double t=static_cast<double>(rendered+i)/48000;
                random^=random<<13;random^=random>>17;random^=random<<5;
                noise=.8f*noise+.2f*(static_cast<float>(random)/4294967295.0f*2-1);
                const double edge=std::clamp(std::min(t-.5,seconds-.5-t)/.05,0.0,1.0);
                const double n=2*std::numbers::pi*t;
                const float left=static_cast<float>(edge*(.012*std::sin(n*997)+.008*std::sin(n*61)+.014*noise));
                const float right=static_cast<float>(edge*(.010*std::sin(n*1499)+.008*std::sin(n*61)-.014*noise));
                data[i*2]=left;data[i*2+1]=right;
                if(record){stimulus.push_back(left);stimulus.push_back(right);}
            }
            check(writer->ReleaseBuffer(count,0),"Render release");rendered+=count;
        };
        fill(static_cast<UINT32>(std::min<std::uint64_t>(capacity,total)));
        check(capture->Start(),"Capture start");check(render->Start(),"Render start");
        const auto began=GetTickCount64();
        HANDLE events[]{captureEvent.value,renderEvent.value};
        while(GetTickCount64()-began<static_cast<ULONGLONG>((seconds+.5)*1000)) {
            const auto which=WaitForMultipleObjects(2,events,FALSE,1000);
            if(which==WAIT_TIMEOUT)throw std::runtime_error("Audio events stalled");
            if(which==WAIT_FAILED)throw std::runtime_error("Audio wait failed");
            UINT32 packet=0;
            check(reader->GetNextPacketSize(&packet),"Capture packet size");
            while(packet) {
                BYTE* raw=nullptr;UINT32 frames=0;DWORD flags=0;UINT64 position=0,qpc=0;
                check(reader->GetBuffer(&raw,&frames,&flags,&position,&qpc),"Capture acquire");
                if(flags&AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY)++flagsCount;
                if(havePosition&&position>previousEnd)positionGaps+=position-previousEnd;
                previousEnd=position+frames;havePosition=true;
                for(std::size_t i=0;i<static_cast<std::size_t>(frames)*2;++i) {
                    float x=flags&AUDCLNT_BUFFERFLAGS_SILENT?0:reinterpret_cast<float*>(raw)[i];
                    if(!std::isfinite(x)){++nonfinite;x=0;}
                    if(std::abs(x)>1)++clipped;
                    energy+=static_cast<double>(x)*x;peak=std::max(peak,std::abs(x));
                    if(record)recorded.push_back(x);
                }
                captured+=frames;check(reader->ReleaseBuffer(frames),"Capture release");
                check(reader->GetNextPacketSize(&packet),"Next capture packet");
            }
            if(rendered<total) {
                UINT32 padding=0;check(render->GetCurrentPadding(&padding),"Render padding");
                const auto count=static_cast<UINT32>(std::min<std::uint64_t>(capacity-padding,total-rendered));
                if(count)fill(count);
            }
        }
        check(render->Stop(),"Render stop");check(capture->Stop(),"Capture stop");
        if(record) {
            const std::filesystem::path directory(argv[4]);std::filesystem::create_directories(directory);
            writeWav(directory/L"stimulus.wav",stimulus,48000);writeWav(directory/L"capture.wav",recorded,f->nSamplesPerSec);
        }
        std::cout<<"{\"renderedFrames\":"<<rendered<<",\"capturedFrames\":"<<captured
            <<",\"renderRate\":48000,\"captureRate\":"<<f->nSamplesPerSec
            <<",\"captureDiscontinuityFlags\":"<<flagsCount<<",\"capturePositionGapFrames\":"<<positionGaps
            <<",\"nonfiniteSamples\":"<<nonfinite<<",\"clippedSamples\":"<<clipped
            <<",\"capturePeak\":"<<peak<<",\"captureRms\":"<<std::sqrt(energy/std::max<std::uint64_t>(1,captured*2))<<"}\n";
        return nonfinite||clipped||rendered!=total?2:0;
    } catch(const std::exception& e) {
        if(render)render->Stop();if(capture)capture->Stop();std::cerr<<e.what()<<'\n';
        return 1;
    }
}
#endif
