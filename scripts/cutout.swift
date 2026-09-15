// 흰 배경으로 생성된 캐릭터 이미지에서 배경을 지운다 (macOS Vision 피사체 분리).
// 사용법: swift scripts/cutout.swift <png> [<png> ...]   — 파일을 제자리에서 덮어쓴다.
import CoreImage
import Foundation
import ImageIO
import Vision

let context = CIContext()
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!

for path in CommandLine.arguments.dropFirst() {
    let url = URL(fileURLWithPath: path)
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else {
        print("skip (unreadable) \(path)")
        continue
    }
    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(cgImage: image, options: [:])
    do {
        try handler.perform([request])
        guard let observation = request.results?.first else {
            print("skip (no subject) \(path)")
            continue
        }
        let buffer = try observation.generateMaskedImage(
            ofInstances: observation.allInstances, from: handler, croppedToInstancesExtent: false)
        try context.writePNGRepresentation(
            of: CIImage(cvPixelBuffer: buffer), to: url, format: .RGBA8, colorSpace: srgb)
        print("cut \(path)")
    } catch {
        print("fail \(path): \(error)")
    }
}
