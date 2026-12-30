# Recebe uma linha em base64 (texto UTF-8). Devolve o audio em base64 (PCM 16 bits, mono, 22050 Hz) e uma linha vazia.
Add-Type -AssemblyName System.Speech
$voz = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voz.SelectVoiceByHints('Female', 'Adult', 0, [Globalization.CultureInfo]'pt-BR')
$formato = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, 'Sixteen', 'Mono')
while ($null -ne ($linha = [Console]::In.ReadLine())) {
  $saida = New-Object IO.MemoryStream
  try {
    $voz.SetOutputToAudioStream($saida, $formato)
    $voz.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($linha)))
    $voz.SetOutputToNull()
  } catch { [Console]::Error.WriteLine($_) }
  if ($saida.Length) { [Console]::Out.WriteLine([Convert]::ToBase64String($saida.ToArray())) }
  [Console]::Out.WriteLine()
}
