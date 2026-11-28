const STRINGS = {
  en: {
    appName: 'Auto Clip', addVideo: 'Add video', project: 'Project', language: 'Language',
    clips: 'Clips', score: 'score', noClips: 'No clips yet. Add a video to start.',
    layout: 'Layout', caption: 'Caption', export: 'Export',
    canvasSize: 'Canvas size', layoutMode: 'Layout mode',
    layout_blur: 'Blur', layout_follow: 'Follow', layout_split: 'Split',
    manualCrop: 'Manual crop position', cropHint: 'Horizontal position',
    typography: 'Typography', fontSize: 'Size', letterSpacing: 'Letter spacing',
    alignment: 'Alignment', importFont: 'Import TTF/OTF',
    googleFonts: 'Google Fonts (downloaded on first use)', installedFonts: 'Installed',
    downloadingFont: 'Downloading font', fill: 'Fill', activeWord: 'Active word',
    stroke: 'Stroke', opacity: 'Opacity', position: 'Position', autoPosition: 'Auto position',
    textOptions: 'Text', uppercase: 'UPPERCASE', wordsPerLine: 'Words per line',
    outputFolder: 'Output folder', chooseFolder: 'Choose folder', exportMp4: 'Export MP4',
    saveAs: 'Save as...', save: 'Save', saved: 'Saved',
    exporting: 'Exporting... this can take a few minutes', exportDone: 'Done:',
    calculating: 'Calculating...', preparing: 'Preparing preview...',
    processing: 'Processing video...', play: 'Play / Pause', seconds: 'sec',
    transcript: 'Transcript', selectedWord: 'Selected word', editText: 'Edit text',
    cutWord: 'Cut from video', restoreWord: 'Restore to video',
    startHere: 'Start here', endHere: 'End here', resetRange: 'Reset clip range',
    wordHint: 'Click a word to jump to it. Double-click to edit its text.',
    dragHint: 'Drag the caption in the preview to move it.',
    enterVideoPath: 'Path of the video file', enterFolder: 'Path of the output folder',
    enterOutputPath: 'Path of the output file', enterFontPath: 'Path of the TTF/OTF file',
  },
  id: {
    appName: 'Auto Clip', addVideo: 'Tambah video', project: 'Proyek', language: 'Bahasa',
    clips: 'Klip', score: 'skor', noClips: 'Belum ada klip. Tambahkan video untuk mulai.',
    layout: 'Layout', caption: 'Caption', export: 'Export',
    canvasSize: 'Ukuran canvas', layoutMode: 'Mode layout',
    layout_blur: 'Blur', layout_follow: 'Ikuti', layout_split: 'Bagi',
    manualCrop: 'Posisi crop manual', cropHint: 'Posisi horizontal',
    typography: 'Tipografi', fontSize: 'Ukuran', letterSpacing: 'Jarak huruf',
    alignment: 'Perataan', importFont: 'Import TTF/OTF',
    googleFonts: 'Google Fonts (diunduh saat pertama dipakai)', installedFonts: 'Terpasang',
    downloadingFont: 'Mengunduh font', fill: 'Isi', activeWord: 'Kata aktif',
    stroke: 'Border', opacity: 'Opacity', position: 'Posisi', autoPosition: 'Posisi otomatis',
    textOptions: 'Teks', uppercase: 'HURUF BESAR', wordsPerLine: 'Kata per baris',
    outputFolder: 'Folder output', chooseFolder: 'Pilih folder', exportMp4: 'Export MP4',
    saveAs: 'Simpan sebagai...', save: 'Simpan', saved: 'Tersimpan',
    exporting: 'Mengekspor... bisa beberapa menit', exportDone: 'Selesai:',
    calculating: 'Menghitung...', preparing: 'Menyiapkan pratinjau...',
    processing: 'Memproses video...', play: 'Putar / Jeda', seconds: 'dtk',
    transcript: 'Transkrip', selectedWord: 'Kata terpilih', editText: 'Edit teks',
    cutWord: 'Potong dari video', restoreWord: 'Kembalikan ke video',
    startHere: 'Mulai di sini', endHere: 'Akhiri di sini', resetRange: 'Reset batas klip',
    wordHint: 'Klik kata untuk melompat ke sana. Klik dua kali untuk mengedit teksnya.',
    dragHint: 'Seret caption di pratinjau untuk memindahkannya.',
    enterVideoPath: 'Path file video', enterFolder: 'Path folder output',
    enterOutputPath: 'Path file output', enterFontPath: 'Path file TTF/OTF',
  },
}

export function makeT(lang) {
  return key => (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key
}

const WEIGHT_NAMES = {
  100: 'Thin', 200: 'Extra Light', 300: 'Light', 400: 'Regular', 500: 'Medium',
  600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black',
}

export function weightName(weight) {
  return WEIGHT_NAMES[weight] || String(weight)
}
