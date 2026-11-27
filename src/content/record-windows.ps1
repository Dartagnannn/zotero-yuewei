$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class YueweiRecording {
    [DllImport("winmm.dll", CharSet = CharSet.Unicode)]
    private static extern int mciSendString(string command, StringBuilder result, int length, IntPtr callback);
    [DllImport("winmm.dll", CharSet = CharSet.Unicode)]
    private static extern bool mciGetErrorString(int code, StringBuilder result, int length);
    public static void Command(string command) {
        int code = mciSendString(command, null, 0, IntPtr.Zero);
        if (code == 0) return;
        var message = new StringBuilder(256);
        mciGetErrorString(code, message, message.Capacity);
        throw new InvalidOperationException(message.ToString());
    }
}
'@
try {
    [YueweiRecording]::Command('open new type waveaudio alias yuewei')
    [YueweiRecording]::Command('set yuewei format tag pcm channels 1 samplespersec 16000 bytespersec 32000 alignment 2 bitspersample 16')
    [YueweiRecording]::Command('record yuewei')
    [Console]::WriteLine('READY')
    if ([Console]::ReadLine() -eq 'save') {
        [YueweiRecording]::Command('stop yuewei')
        [YueweiRecording]::Command('save yuewei "' + $env:YUEWEI_VOICE_FILE + '"')
    }
}
catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
finally {
    try { [YueweiRecording]::Command('close yuewei') } catch {}
}
