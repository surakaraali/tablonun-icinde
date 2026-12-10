// Reads JPEG frames from stdin (each a 4-byte big-endian length, then the bytes) and writes an H.264 mp4
// with AVAssetWriter, the Mac's own encoder, so no ffmpeg is needed. record.mjs compiles and runs it:
// encode <out.mp4> <width> <height> <fps> <bits per second>
import AVFoundation
import ImageIO

let arg = CommandLine.arguments
let url = URL(fileURLWithPath: arg[1])
let w = Int(arg[2])!, h = Int(arg[3])!, fps = Int32(arg[4])!, bitrate = Int(arg[5])!
try? FileManager.default.removeItem(at: url)

let writer = try! AVAssetWriter(outputURL: url, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: w, AVVideoHeightKey: h,
  AVVideoCompressionPropertiesKey: [
    AVVideoAverageBitRateKey: bitrate,
    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    AVVideoExpectedSourceFrameRateKey: fps,
    AVVideoMaxKeyFrameIntervalKey: fps,
  ],
  AVVideoColorPropertiesKey: [
    AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
    AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
    AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
  ],
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: w, kCVPixelBufferHeightKey as String: h,
])
writer.add(input)
writer.startWriting()
writer.startSession(atSourceTime: .zero)

let stdin = FileHandle.standardInput
func read(_ count: Int) -> Data? {
  var d = Data()
  while d.count < count {
    let chunk = stdin.readData(ofLength: count - d.count)
    if chunk.isEmpty { return nil }
    d.append(chunk)
  }
  return d
}

let space = CGColorSpace(name: CGColorSpace.sRGB)!
var n: Int64 = 0
while let head = read(4) {
  let len = head.reduce(0) { $0 << 8 | Int($1) }
  guard let jpg = read(len), let src = CGImageSourceCreateWithData(jpg as CFData, nil),
        let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { break }
  while !input.isReadyForMoreMediaData { usleep(2000) }
  var pb: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &pb)
  CVPixelBufferLockBaseAddress(pb!, [])
  let ctx = CGContext(data: CVPixelBufferGetBaseAddress(pb!), width: w, height: h, bitsPerComponent: 8,
                      bytesPerRow: CVPixelBufferGetBytesPerRow(pb!), space: space,
                      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
  ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
  CVPixelBufferUnlockBaseAddress(pb!, [])
  adaptor.append(pb!, withPresentationTime: CMTime(value: n, timescale: fps))
  n += 1
}

input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
if writer.status != .completed {
  FileHandle.standardError.write("encode failed: \(writer.error?.localizedDescription ?? "unknown")\n".data(using: .utf8)!)
  exit(1)
}
print("\(n) frames, \(String(format: "%.1f", Double(n) / Double(fps))) s → \(arg[1])")
