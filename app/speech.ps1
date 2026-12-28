param(
  [Parameter(Mandatory=$true)][string]$Manifest
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$job = Get-Content -LiteralPath $Manifest -Raw -Encoding UTF8 | ConvertFrom-Json
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name })
  if (!$voices.Count) { throw 'No Windows desktop speech voice is installed.' }
  $name = $voices | Where-Object { $_ -match ('\b' + [regex]::Escape($job.voice) + '\b') } | Select-Object -First 1
  if (!$name) { $name = $voices[0] }
  $synth.SelectVoice($name)
  Write-Output $name
  foreach ($line in $job.lines) {
    $synth.SetOutputToWaveFile($line.file)
    $synth.Speak([string]$line.text)
    $synth.SetOutputToNull()
  }
} finally {
  $synth.Dispose()
}
