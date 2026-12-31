import AppKit
import Vision
var aus: [[String: Any]] = []
let ordner = CommandLine.arguments[1]
for n in try FileManager.default.contentsOfDirectory(atPath: ordner).sorted() where n.hasSuffix(".jpg") {
    guard let b = NSImage(contentsOfFile: ordner + "/" + n)?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
    let r = VNRecognizeTextRequest()
    r.recognitionLevel = .accurate; r.usesLanguageCorrection = false; r.recognitionLanguages = ["en-US", "de-DE"]; r.minimumTextHeight = 0.008
    try VNImageRequestHandler(cgImage: b).perform([r])
    aus.append(["bild": n, "texte": (r.results ?? []).compactMap { $0.topCandidates(1).first?.string }])
}
try JSONSerialization.data(withJSONObject: aus).write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
