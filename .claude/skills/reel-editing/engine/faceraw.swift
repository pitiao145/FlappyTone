// FlappyTone fork: raw face boxes per frame for cut-check (no gap filling, no smoothing: a missing face is the signal).
//   faceraw <dir of %05d.jpg> <out.json>  ->  [[cx, cy, w, h] | null, ...] in image px (y down)
import Foundation
import Vision
import CoreImage

let a = CommandLine.arguments
guard a.count == 3 else { print("usage: faceraw <dir> <out.json>"); exit(1) }
let dir = URL(fileURLWithPath: a[1])
let files = (try FileManager.default.contentsOfDirectory(atPath: dir.path)).filter { $0.hasSuffix(".jpg") }.sorted()
var out: [Any] = []
for f in files {
  guard let img = CIImage(contentsOf: dir.appendingPathComponent(f)) else { out.append(NSNull()); continue }
  let W = Double(img.extent.width), H = Double(img.extent.height)
  let req = VNDetectFaceRectanglesRequest()
  try VNImageRequestHandler(ciImage: img, options: [:]).perform([req])
  if let b = (req.results ?? []).max(by: { $0.boundingBox.width < $1.boundingBox.width })?.boundingBox {
    out.append([Double(b.midX) * W, (1 - Double(b.midY)) * H, Double(b.width) * W, Double(b.height) * H])
  } else { out.append(NSNull()) }
}
try JSONSerialization.data(withJSONObject: out).write(to: URL(fileURLWithPath: a[2]))
print("faceraw: \(files.count) frames")
