import UIKit
import ARKit
import SceneKit
import simd
import Capacitor

/// Measures with the camera on any iPhone that has ARKit, with or without LiDAR.
/// Swift only finds the points that were tapped: public/js/measure.js does the maths, where it can be tested.
///
/// From JavaScript (registered in MainViewController; called by public/js/measuretools.js):
///   Capacitor.Plugins.ARMeasure.isSupported()  -> { supported: Bool }
///   Capacitor.Plugins.ARMeasure.measure({ mode, labels })
///     mode "distance": two points on any surface. mode "floor": two points on the floor; the first one fixes the
///     floor's height, so the second lands on the floor even when furniture covers it. mode "height": a point on the
///     floor, then the top, which only moves straight up from it and stops at the ceiling once ARKit has found that
///     (then the top's `on` is "ceiling").
///     mode "corners": a whole room, tapped corner by corner (ARCornersViewController). It resolves with
///     { mode, corners: [{ x, y, z, walls? }], close?, height?, openings: [{ kind, wall, a, b }], floorY, source, lidar }.
///     mode "box", with size: { w, d, h } in cm: "Will it fit here?", a see-through box of that size on the floor
///     (ARBoxViewController). It resolves with { mode, box: { x, z, yaw, w, d, h }, walls: [{ a, b, door? }], floorY,
///     source, lidar }: where the box stands, and the walls ARKit found near it, as lines on the floor.
///     mode "door", with kind "door" or "lift": a doorway's width and height, and a lift's depth (ARDoorViewController).
///     It resolves with { mode, kind, points: [{ x, y, z, on }], floorY, source, lidar }: both sides at the floor, the
///     top of the opening, and for a lift the back wall at the floor.
///     mode "circle": a round table or pillar, by three taps round its edge (ARCircleViewController). It resolves with
///     { mode, points: [{ x, y, z, on }], ground?, source, lidar }: ground is the floor's height, when the phone found it.
///     mode "walk", with room (public/js/meshpack.js's packed room, plus pieces, start, outline, hold, sky and map):
///     "Step inside" (ARWalkViewController), walking through the planned room with the phone, as in VR. It ends by
///     being closed, so it rejects as cancelled.
///     mode "autoscan": Auto Scan (ARAutoScanViewController), a room found by walking round it, nothing tapped. While it
///     runs it sends the "autoscan" event every second and a half ({ kind: "live", floorY, ceilingY?, planes, points,
///     trail }, see public/js/autoscan.js), and draws what ARMeasure.autoscanView({ walls, outline, gaps, closed })
///     sends back. It resolves with the same and { mode, covered, keyframes: { count, folder }, source, lidar }.
///     The other modes resolve with { mode, points: [{ x, y, z, on }], floorY, source, lidar }, in centimetres with y up;
///     rejects with "cancelled" when the user cancels, or with a plain sentence when something goes wrong.
///   Capacitor.Plugins.ARMeasure.shareFile({ name, text })  -> { shared: Bool }
///     The share sheet, with `text` as a file called `name`: to save it to Files or send it on. Auto Scan's "Save scan
///     file" uses it, so a scan that came out wrong can be looked at on a computer.
@objc(ARMeasurePlugin)
public class ARMeasurePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ARMeasurePlugin"
    public let jsName = "ARMeasure"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "measure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "autoscanView", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise)
    ]

    @objc func isSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": ARWorldTrackingConfiguration.isSupported])
    }

    @objc func measure(_ call: CAPPluginCall) {
        guard ARWorldTrackingConfiguration.isSupported else {
            call.reject("This device can't measure with its camera.")
            return
        }
        guard let mode = ARMeasureMode(rawValue: call.getString("mode") ?? "") else {
            call.reject("This version of Arcasa doesn't have that measuring tool.")
            return
        }
        let labels = ARMeasureLabels(call.getObject("labels") ?? [:])
        // "Will it fit here?" shows a piece at its size: width, height and depth in metres.
        var size = simd_float3(repeating: 1)
        if mode == .box {
            let given = call.getObject("size") ?? [:]
            guard let w = ARMeasurePlugin.metres(given["w"]), let d = ARMeasurePlugin.metres(given["d"]),
                  let h = ARMeasurePlugin.metres(given["h"]) else {
                call.reject("That size can't be shown.")
                return
            }
            size = simd_float3(w, h, d)
        }
        let boxSize = size
        let lift = call.getString("kind") == "lift"
        // The walk-through's room, built here, off the main queue: it can be a lot of meshes.
        var walkRoom: ARWalkRoom?
        if mode == .walk {
            guard let given = call.getObject("room"), let room = ARWalkRoom(given) else {
                call.reject("That room can't be shown.")
                return
            }
            walkRoom = room
        }
        let roomToWalk = walkRoom
        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.bridge?.viewController, presenter.presentedViewController == nil else {
                call.reject("The camera couldn't open.")
                return
            }
            let finish: (ARMeasureOutcome) -> Void = { outcome in
                switch outcome {
                case .done(let result): call.resolve(result)
                case .cancelled: call.reject("cancelled", "cancelled")
                case .failed(let message): call.reject(message)
                }
            }
            let screen: ARMeasureViewController
            switch mode {
            case .corners: screen = ARCornersViewController(mode: mode, labels: labels, finish: finish)
            case .box: screen = ARBoxViewController(size: boxSize, labels: labels, finish: finish)
            case .door: screen = ARDoorViewController(lift: lift, labels: labels, finish: finish)
            case .circle: screen = ARCircleViewController(labels: labels, finish: finish)
            case .walk:
                guard let room = roomToWalk else {
                    call.reject("That room can't be shown.")
                    return
                }
                screen = ARWalkViewController(room: room, labels: labels, finish: finish)
            case .autoscan:
                let plugin = self
                screen = ARAutoScanViewController(labels: labels, finish: finish) { [weak plugin] data in plugin?.notifyListeners("autoscan", data: data) }
            default: screen = ARMeasureViewController(mode: mode, labels: labels, finish: finish)
            }
            presenter.present(screen, animated: true)
        }
    }

    /// Auto Scan's walls so far, from public/js/autoscan.js, for its screen to draw.
    @objc func autoscanView(_ call: CAPPluginCall) {
        let walls = call.getArray("walls") ?? []
        let outline = call.getArray("outline") ?? []
        let gaps = call.getArray("gaps") ?? []
        let closed = call.getBool("closed") ?? false
        DispatchQueue.main.async { [weak self] in
            let seen = ARAutoScanView(walls: walls, outline: outline, gaps: gaps, closed: closed, time: CACurrentMediaTime())
            (self?.bridge?.viewController?.presentedViewController as? ARAutoScanViewController)?.receive(seen)
            call.resolve()
        }
    }

    /// The share sheet with one file: `text` written to a file called `name` in the app's temporary folder, which goes
    /// once the sheet closes. Resolves with whether the user saved or sent it.
    @objc func shareFile(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.reject("There's nothing to save.")
            return
        }
        // Only a plain file name: no folders.
        let given = (call.getString("name") ?? "").components(separatedBy: CharacterSet(charactersIn: "/\\:")).joined(separator: "-")
        let name = given.isEmpty ? "arcasa.json" : given
        DispatchQueue.main.async { [weak self] in
            guard var top = self?.bridge?.viewController else {
                call.reject("The file couldn't be saved.")
                return
            }
            while let shown = top.presentedViewController { top = shown }
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            do {
                try text.write(to: url, atomically: true, encoding: .utf8)
            } catch {
                call.reject("The file couldn't be saved.")
                return
            }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            var answered = false
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                guard !answered else { return }
                answered = true
                try? FileManager.default.removeItem(at: url)
                call.resolve(["shared": completed])
            }
            // On an iPad the sheet is a popover, which has to point at something: the middle of the screen.
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = top.view
                pop.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.midY, width: 0, height: 0)
                pop.permittedArrowDirections = []
            }
            top.present(sheet, animated: true)
        }
    }

    /// A size from JavaScript in cm, as metres. Nil unless it's a real size, from 1 cm to 20 m.
    private static func metres(_ value: Any?) -> Float? {
        let cm: Double
        if let n = value as? NSNumber {
            cm = n.doubleValue
        } else if let d = value as? Double {
            cm = d
        } else if let i = value as? Int {
            cm = Double(i)
        } else {
            return nil
        }
        guard cm.isFinite, cm >= 1, cm <= 2000 else { return nil }
        return Float(cm / 100)
    }
}

enum ARMeasureMode: String {
    case distance
    case floor
    case height
    case corners
    case box
    case door
    case circle
    case walk
    case autoscan
}

/// The words on the screen, sent by the web app in the user's language, with English to fall back on.
struct ARMeasureLabels {
    let add: String
    let undo: String
    let done: String
    let cancel: String
    let length: String // "{n} cm"
    let first: String
    let second: String
    let ready: String
    let starting: String
    let noSurface: String
    let noTop: String
    let floorFound: String
    let ceilingFound: String
    let noCeiling: String
    let slowly: String
    let dark: String
    let texture: String
    let noCamera: String
    private let given: JSObject

    /// A word only one tool uses.
    func more(_ key: String, _ fallback: String) -> String {
        return (given[key] as? String) ?? fallback
    }

    init(_ given: JSObject) {
        self.given = given
        func text(_ key: String, _ fallback: String) -> String {
            return (given[key] as? String) ?? fallback
        }
        add = text("add", "Add point")
        undo = text("undo", "Undo")
        done = text("done", "Done")
        cancel = text("cancel", "Cancel")
        length = text("length", "{n} cm")
        first = text("first", "Aim at one side of the gap, then tap Add point.")
        second = text("second", "Now aim at the other side, straight across.")
        ready = text("ready", "Tap Done, or Undo to place that point again.")
        starting = text("starting", "Move the phone slowly from side to side.")
        noSurface = text("noSurface", "No surface found here. Move a little closer, or aim beside it.")
        noTop = text("noTop", "Step back a little, then aim at the top.")
        floorFound = text("floorFound", "Floor found. Aim right below the spot, then tap Add point.")
        ceilingFound = text("ceilingFound", "Ceiling found. Tap Add point.")
        noCeiling = text("noCeiling", "Ceiling not found yet. Point at it and move slowly.")
        slowly = text("slowly", "Move slowly.")
        dark = text("dark", "Too dark. Turn on a light.")
        texture = text("texture", "Aim at a spot with some texture. Plain walls are hard to see.")
        noCamera = text("noCamera", "Arcasa needs the camera to measure. Turn it on in the iPhone's Settings, under Arcasa.")
    }
}

enum ARMeasureOutcome {
    case done([String: Any])
    case cancelled
    case failed(String)
}

/// Full screen: the camera with a crosshair in the middle, and a dot where the crosshair lands on a surface.
/// Add point keeps the dot, Undo takes the last one back, Done sends the points to JavaScript.
///
/// `sceneReconstruction` and `sceneDepth` stay off, so the tool is the same on phones without LiDAR. On a phone that
/// has it, ARKit still uses LiDAR by itself to find surfaces; the result says so in `lidar`.
class ARMeasureViewController: UIViewController, ARSessionDelegate {
    fileprivate struct Spot {
        let position: simd_float3 // metres
        let on: String // what the crosshair hit: "plane", "estimated", "floor", "above" or "ceiling"
    }

    fileprivate static let needed = 2 // points in a gap or a height
    fileprivate static let farthest: Float = 10 // metres: past this, aiming at the floor is too shallow to trust
    fileprivate static let steepest: Float = 0.34 // the cosine of 70 degrees: looking up more steeply, a small tilt is a big error
    fileprivate static let snap: Float = 0.12 // metres: aiming this close under the ceiling means the ceiling
    fileprivate static let found = UIColor(red: 0.45, green: 0.85, blue: 0.5, alpha: 1)
    // Ocean blue (#3D9BFF), the logo's dot, for what is live or what you act on over the camera; the dark screens are #0F1115.
    fileprivate static let gold = UIColor(red: 0.239, green: 0.608, blue: 1.0, alpha: 1)
    fileprivate static let shade = UIColor(red: 0.059, green: 0.067, blue: 0.082, alpha: 0.8)

    fileprivate let mode: ARMeasureMode
    fileprivate let labels: ARMeasureLabels
    fileprivate let finish: (ARMeasureOutcome) -> Void

    fileprivate let arView = ARSCNView(frame: .zero)
    fileprivate let coaching = ARCoachingOverlayView()
    fileprivate let crosshair = UIImageView(image: UIImage(systemName: "plus", withConfiguration: UIImage.SymbolConfiguration(pointSize: 26, weight: .light)))
    fileprivate let hintLabel = UILabel()
    fileprivate let readoutLabel = UILabel()
    fileprivate var readoutBox: UIView!
    fileprivate var bottom: UIStackView!
    fileprivate var addButton: UIButton!
    fileprivate var undoButton: UIButton!
    fileprivate var doneButton: UIButton!

    fileprivate let aimDot = ARMeasureViewController.makeDot()
    fileprivate let line = ARMeasureViewController.makeLine()
    fileprivate var dots: [SCNNode] = []

    fileprivate var points: [Spot] = []
    fileprivate var aim: Spot? // where Add point would put the next one
    fileprivate var aimedAt: TimeInterval = 0
    fileprivate var onCeiling = false // whether the line is drawn as stopped at the ceiling
    fileprivate var floorY: Float? // metres; set by the first point, when that's on the floor
    fileprivate var started = false
    fileprivate var finished = false
    fileprivate var wasIdleTimerDisabled = false

    init(mode: ARMeasureMode, labels: ARMeasureLabels, finish: @escaping (ARMeasureOutcome) -> Void) {
        self.mode = mode
        self.labels = labels
        self.finish = finish
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
        isModalInPresentation = true
    }

    /// Whether the first point has to be on the floor.
    fileprivate var fromFloor: Bool { return mode != .distance }

    required init?(coder: NSCoder) {
        fatalError("ARMeasureViewController is made in code")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        arView.frame = view.bounds
        arView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        arView.session.delegate = self // its calls arrive on the main queue
        view.addSubview(arView)

        aimDot.isHidden = true
        line.isHidden = true
        arView.scene.rootNode.addChildNode(aimDot)
        arView.scene.rootNode.addChildNode(line)

        crosshair.tintColor = .white
        crosshair.layer.shadowOpacity = 0.7 // so it shows on a white wall
        crosshair.layer.shadowRadius = 2
        crosshair.layer.shadowOffset = .zero
        crosshair.center = CGPoint(x: view.bounds.midX, y: view.bounds.midY)
        crosshair.autoresizingMask = [.flexibleTopMargin, .flexibleBottomMargin, .flexibleLeftMargin, .flexibleRightMargin]
        view.addSubview(crosshair)

        coaching.session = arView.session
        coaching.goal = fromFloor ? .horizontalPlane : .anyPlane
        coaching.activatesAutomatically = true
        coaching.frame = view.bounds
        coaching.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(coaching)

        layOutControls() // above the coaching, so Cancel always works
        refresh(warning: labels.starting)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !started else { return }
        started = true
        wasIdleTimerDisabled = UIApplication.shared.isIdleTimerDisabled
        UIApplication.shared.isIdleTimerDisabled = true
        startTracking()
    }

    /// Starts from nothing: the points so far belong to the old map of the room, so they go too.
    fileprivate func startTracking() {
        points.removeAll()
        aim = nil
        floorY = nil
        let configuration = ARWorldTrackingConfiguration()
        configuration.planeDetection = [.horizontal, .vertical]
        arView.session.run(configuration, options: [.resetTracking, .removeExistingAnchors])
    }

    // MARK: aiming

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        guard !finished else { return }
        let warning = trackingWarning(frame)
        let eye = Self.position(frame.camera.transform)
        if warning != nil || points.count >= Self.needed {
            aim = nil
        } else if let spot = findSpot(eye: eye) {
            aim = spot
            aimedAt = frame.timestamp
        } else if frame.timestamp - aimedAt > 0.25 {
            aim = nil // a frame or two without a surface doesn't make the dot flicker
        }
        draw(eye: eye)
        refresh(warning: warning)
    }

    /// What's wrong with the tracking, in the user's words, or nil when it's good enough to measure.
    fileprivate func trackingWarning(_ frame: ARFrame) -> String? {
        switch frame.camera.trackingState {
        case .normal:
            return nil
        case .notAvailable:
            return labels.starting
        case .limited(let reason):
            switch reason {
            case .excessiveMotion:
                return labels.slowly
            case .insufficientFeatures:
                // ARKit doesn't say "dark"; its light estimate does. A well-lit room is about 1000.
                let light = frame.lightEstimate?.ambientIntensity ?? 1000
                return light < 200 ? labels.dark : labels.texture
            default:
                return labels.starting
            }
        }
    }

    /// Where the crosshair lands.
    fileprivate func findSpot(eye: simd_float3) -> Spot? {
        let centre = CGPoint(x: arView.bounds.midX, y: arView.bounds.midY)

        if mode == .height, let base = points.first?.position {
            return findTop(above: base, from: centre, eye: eye)
        }

        // The floor's height is known: carry the line of sight on to it, through anything in the way.
        if let floorY = floorY {
            guard let ray = arView.raycastQuery(from: centre, allowing: .estimatedPlane, alignment: .any) else { return nil }
            let along = (floorY - ray.origin.y) / ray.direction.y
            let position = ray.origin + ray.direction * along
            guard along > 0, Self.usable(position), simd_distance(eye, position) < Self.farthest else { return nil }
            return Spot(position: position, on: "floor")
        }

        // The floor's height moves every later point, so there a whole detected floor beats a guess at one spot.
        // Anywhere else the guess goes first: it finds the side of a cupboard, not the wall behind it.
        let targets: [ARRaycastQuery.Target] = fromFloor ? [.existingPlaneGeometry, .estimatedPlane] : [.estimatedPlane, .existingPlaneGeometry]
        for target in targets {
            guard let query = arView.raycastQuery(from: centre, allowing: target, alignment: fromFloor ? .horizontal : .any),
                  let hit = arView.session.raycast(query).first else { continue }
            let position = Self.position(hit.worldTransform)
            guard Self.usable(position) else { continue }
            if fromFloor && position.y > eye.y - 0.3 { continue } // a shelf or the ceiling, not the floor
            if mode == .height, let plane = hit.anchor as? ARPlaneAnchor, case .floor = plane.classification {
                return Spot(position: position, on: "floor")
            }
            return Spot(position: position, on: target == .estimatedPlane ? "estimated" : "plane")
        }
        return nil
    }

    /// How high the crosshair points on the upright line over `base`. No surface is needed up there, so a plain ceiling
    /// is no problem. The line of sight is carried on to an upright sheet through `base` that faces the phone.
    /// Once the ceiling has been found, the line stops exactly there, however far past it the phone points.
    fileprivate func findTop(above base: simd_float3, from centre: CGPoint, eye: simd_float3) -> Spot? {
        guard let ray = arView.raycastQuery(from: centre, allowing: .estimatedPlane, alignment: .any) else { return nil }
        let sight = simd_normalize(ray.direction)
        let across = simd_float2(base.x - ray.origin.x, base.z - ray.origin.z)
        let away = simd_length(across)
        let ahead = away > 0.01 ? simd_dot(simd_float2(sight.x, sight.z), across / away) : 0
        let steep = ahead <= Self.steepest
        let aimed = steep ? 0 : ray.origin.y + sight.y * away / ahead
        if let ceiling = ceilingHeight(over: base, eye: eye), steep ? sight.y > 0.9 : aimed > ceiling - Self.snap {
            return Spot(position: simd_float3(base.x, ceiling, base.z), on: "ceiling")
        }
        guard !steep else { return nil }
        let position = simd_float3(base.x, aimed, base.z)
        guard Self.usable(position), position.y > base.y + 0.01, simd_distance(eye, position) < Self.farthest else { return nil }
        return Spot(position: position, on: "above")
    }

    /// The height of the ceiling ARKit has found nearest to straight above `base`, or nil. With LiDAR it's found faster.
    fileprivate func ceilingHeight(over base: simd_float3, eye: simd_float3) -> Float? {
        var best: (sure: Bool, off: Float, y: Float)?
        for case let plane as ARPlaneAnchor in arView.session.currentFrame?.anchors ?? [] where plane.alignment == .horizontal {
            let sure: Bool
            switch plane.classification {
            case .ceiling: sure = true
            case .none: sure = false // not recognised yet: only taken when it's as high as a ceiling
            default: continue
            }
            let y = simd_mul(plane.transform, simd_float4(plane.center, 1)).y
            guard y > eye.y + 0.3, sure || y > base.y + 2 else { continue }
            // How far outside the found part the spot is, so a lowered ceiling elsewhere in the room isn't used.
            let spot = simd_mul(plane.transform.inverse, simd_float4(base.x, y, base.z, 1))
            let edge = plane.geometry.boundaryVertices
            guard let minX = edge.map({ $0.x }).min(), let maxX = edge.map({ $0.x }).max(),
                  let minZ = edge.map({ $0.z }).min(), let maxZ = edge.map({ $0.z }).max() else { continue }
            let off = simd_length(simd_float2(max(minX - spot.x, 0, spot.x - maxX), max(minZ - spot.z, 0, spot.z - maxZ)))
            if let b = best, b.sure != sure ? b.sure : b.off <= off { continue }
            best = (sure, off, y)
        }
        return best?.y
    }

    fileprivate static func position(_ t: simd_float4x4) -> simd_float3 {
        return simd_float3(t.columns.3.x, t.columns.3.y, t.columns.3.z)
    }

    fileprivate static func usable(_ p: simd_float3) -> Bool {
        return p.x.isFinite && p.y.isFinite && p.z.isFinite
    }

    // MARK: drawing in the room

    fileprivate static func paint() -> SCNMaterial {
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = gold
        material.readsFromDepthBuffer = false
        return material
    }

    fileprivate static func makeDot() -> SCNNode {
        let ball = SCNSphere(radius: 0.006)
        ball.materials = [paint()]
        return SCNNode(geometry: ball)
    }

    fileprivate static func makeLine() -> SCNNode {
        let rod = SCNCylinder(radius: 0.002, height: 1)
        rod.materials = [paint()]
        return SCNNode(geometry: rod)
    }

    fileprivate func draw(eye: simd_float3) {
        // Farther dots are drawn bigger, so they look the same size on the screen.
        func size(_ p: simd_float3) -> Float { return max(0.4, simd_distance(eye, p)) }

        while dots.count > points.count { dots.removeLast().removeFromParentNode() }
        while dots.count < points.count {
            let node = Self.makeDot()
            arView.scene.rootNode.addChildNode(node)
            dots.append(node)
        }
        for (node, point) in zip(dots, points) {
            node.simdPosition = point.position
            node.simdScale = simd_float3(repeating: size(point.position))
        }

        // Green, with a tap you can feel, when the line reaches the ceiling.
        let top = points.count > 1 ? points[1] : aim
        if (top?.on == "ceiling") != onCeiling {
            onCeiling.toggle()
            for node in [aimDot, line] { node.geometry?.firstMaterial?.diffuse.contents = onCeiling ? Self.found : Self.gold }
            if onCeiling { UIImpactFeedbackGenerator(style: .rigid).impactOccurred() }
        }

        aimDot.isHidden = aim == nil
        if let aim = aim {
            aimDot.simdPosition = aim.position
            aimDot.simdScale = simd_float3(repeating: size(aim.position))
        }

        guard let (a, b) = ends else {
            line.isHidden = true
            return
        }
        lay(line, from: a, to: b, eye: eye)
    }

    /// Stretches a rod between two points; hides it when they're in one spot.
    fileprivate func lay(_ rod: SCNNode, from a: simd_float3, to b: simd_float3, eye: simd_float3) {
        guard simd_distance(a, b) > 0.005 else {
            rod.isHidden = true
            return
        }
        // The rod stands along y and looks the same both ways up, so it's only ever turned towards the upper half.
        var direction = simd_normalize(b - a)
        if direction.y < 0 { direction = -direction }
        let middle = (a + b) / 2
        let thick = max(0.4, simd_distance(eye, middle))
        rod.simdPosition = middle
        rod.simdOrientation = simd_quatf(from: simd_float3(0, 1, 0), to: direction)
        rod.simdScale = simd_float3(thick, simd_distance(a, b), thick)
        rod.isHidden = false
    }

    /// Both ends of the gap or height: the two points, or the first one and the spot being aimed at.
    fileprivate var ends: (simd_float3, simd_float3)? {
        guard let a = points.first?.position else { return nil }
        if points.count > 1 { return (a, points[1].position) }
        guard let b = aim?.position else { return nil }
        return (a, b)
    }

    // MARK: controls

    fileprivate func layOutControls() {
        let cancel = pill(labels.cancel, background: Self.shade, text: .white) { [weak self] in self?.close(.cancelled) }
        doneButton = pill(labels.done, background: Self.gold, text: UIColor(white: 0.07, alpha: 1)) { [weak self] in self?.doneTapped() }
        undoButton = pill(labels.undo, background: Self.shade, text: .white) { [weak self] in self?.undoTapped() }
        addButton = pill(labels.add, background: Self.gold, text: UIColor(white: 0.07, alpha: 1)) { [weak self] in self?.addTapped() }

        style(hintLabel, .preferredFont(forTextStyle: .subheadline))
        style(readoutLabel, UIFontMetrics.default.scaledFont(for: .monospacedDigitSystemFont(ofSize: 34, weight: .semibold)))
        readoutLabel.accessibilityTraits = .updatesFrequently
        readoutBox = boxed(readoutLabel)

        let buttons = UIStackView(arrangedSubviews: [undoButton, addButton])
        buttons.axis = .horizontal
        buttons.spacing = 10
        undoButton.setContentHuggingPriority(.required, for: .horizontal)
        undoButton.setContentCompressionResistancePriority(.required, for: .horizontal)
        addButton.setContentHuggingPriority(.defaultLow, for: .horizontal)

        bottom = UIStackView(arrangedSubviews: [readoutBox, boxed(hintLabel), buttons])
        bottom.axis = .vertical
        bottom.alignment = .center
        bottom.spacing = 12

        for v in [cancel, doneButton!, bottom!] as [UIView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(v)
        }
        let safe = view.safeAreaLayoutGuide
        let wide = bottom.widthAnchor.constraint(equalTo: safe.widthAnchor, constant: -28)
        wide.priority = .defaultHigh // on an iPad the 520 below wins
        NSLayoutConstraint.activate([
            cancel.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 14),
            cancel.topAnchor.constraint(equalTo: safe.topAnchor, constant: 10),
            doneButton.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -14),
            doneButton.topAnchor.constraint(equalTo: safe.topAnchor, constant: 10),
            wide,
            bottom.widthAnchor.constraint(lessThanOrEqualToConstant: 520),
            bottom.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            bottom.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -16),
            buttons.widthAnchor.constraint(equalTo: bottom.widthAnchor),
            addButton.heightAnchor.constraint(greaterThanOrEqualToConstant: 56)
        ])
    }

    fileprivate func style(_ label: UILabel, _ font: UIFont) {
        label.font = font
        label.adjustsFontForContentSizeCategory = true
        label.textColor = .white
        label.textAlignment = .center
        label.numberOfLines = 0
    }

    fileprivate func boxed(_ label: UILabel) -> UIView {
        let box = UIStackView(arrangedSubviews: [label])
        box.isLayoutMarginsRelativeArrangement = true
        box.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 10, leading: 16, bottom: 10, trailing: 16)
        box.backgroundColor = Self.shade
        box.layer.cornerRadius = 14
        box.isUserInteractionEnabled = false
        return box
    }

    fileprivate func pill(_ title: String, background: UIColor, text: UIColor, action: @escaping () -> Void) -> UIButton {
        var c = UIButton.Configuration.filled()
        c.title = title
        c.baseBackgroundColor = background
        c.baseForegroundColor = text
        c.cornerStyle = .medium
        c.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 18, bottom: 12, trailing: 18)
        return UIButton(configuration: c, primaryAction: UIAction { _ in action() })
    }

    /// Runs on every frame, so it only touches what changed.
    fileprivate func refresh(warning: String?) {
        // While Apple's coaching is up it has the screen to itself, unless both points are placed: then Done must show.
        let full = points.count >= Self.needed
        let coached = coaching.isActive && !full
        show(crosshair, !coached && !full)
        show(bottom, !coached)
        show(doneButton, !coached)

        let hint: String
        if full {
            hint = labels.ready
        } else if let warning = warning {
            hint = warning
        } else if aim == nil {
            hint = mode == .height && !points.isEmpty ? labels.noTop : labels.noSurface
        } else {
            hint = aimHint
        }
        if hintLabel.text != hint { hintLabel.text = hint }

        // Whole centimetres, rounded down as sizeBetween() in measure.js does, so both screens show the same number.
        var length: String?
        if let (a, b) = ends {
            let cm = Int(((Double(simd_distance(a, b)) * 1000).rounded() / 10).rounded(.down))
            length = labels.length.replacingOccurrences(of: "{n}", with: String(cm))
        }
        if readoutLabel.text != length { readoutLabel.text = length }
        show(readoutBox, length != nil)

        enable(addButton, aim != nil)
        enable(undoButton, !points.isEmpty)
        enable(doneButton, full)
    }

    /// What to do next while the crosshair is on something. For a height it also says what that is.
    fileprivate var aimHint: String {
        guard mode == .height, let aim = aim else { return points.isEmpty ? labels.first : labels.second }
        guard let base = points.first?.position else { return aim.on == "floor" ? labels.floorFound : labels.first }
        if aim.on == "ceiling" { return labels.ceilingFound }
        return aim.position.y - base.y > 1.9 ? labels.noCeiling : labels.second
    }

    fileprivate func show(_ v: UIView, _ on: Bool) {
        if v.isHidden == on { v.isHidden = !on }
    }

    fileprivate func enable(_ button: UIButton, _ on: Bool) {
        if button.isEnabled != on { button.isEnabled = on }
    }

    fileprivate func addTapped() {
        guard !finished, points.count < Self.needed, let spot = aim else { return }
        if fromFloor && points.isEmpty { floorY = spot.position.y }
        points.append(spot)
        aim = nil
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    fileprivate func undoTapped() {
        guard !finished, !points.isEmpty else { return }
        points.removeLast()
        if points.isEmpty { floorY = nil }
    }

    fileprivate func doneTapped() {
        guard points.count >= Self.needed else { return }
        var result: [String: Any] = [
            "mode": mode.rawValue,
            "points": points.map { p -> [String: Any] in
                ["x": Self.cm(p.position.x), "y": Self.cm(p.position.y), "z": Self.cm(p.position.z), "on": p.on]
            },
            "source": "arkit",
            "lidar": ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh)
        ]
        if let floorY = floorY { result["floorY"] = Self.cm(floorY) }
        close(.done(result))
    }

    /// Centimetres to a hundredth. Always finite, because NaN can't cross to JavaScript.
    fileprivate static func cm(_ metres: Float) -> Double {
        let v = Double(metres) * 100
        return v.isFinite ? (v * 100).rounded() / 100 : 0
    }

    fileprivate func close(_ outcome: ARMeasureOutcome) {
        guard !finished else { return }
        finished = true
        arView.session.pause()
        UIApplication.shared.isIdleTimerDisabled = wasIdleTimerDisabled
        let finish = self.finish
        dismiss(animated: true) { finish(outcome) }
    }

    // MARK: interruptions and errors

    /// After a phone call or a trip to another app the phone may have moved unseen, so the old points can't be trusted.
    func sessionInterruptionEnded(_ session: ARSession) {
        guard !finished else { return }
        startTracking()
    }

    func session(_ session: ARSession, didFailWithError error: Error) {
        if let ar = error as? ARError, ar.code == .cameraUnauthorized {
            close(.failed(labels.noCamera))
        } else {
            close(.failed(error.localizedDescription))
        }
    }
}

/// A whole room, tapped corner by corner, for phones without LiDAR. Three steps: the corners in order (one hidden by
/// furniture is found from two taps on each wall beside it), the ceiling, then both sides of each door and window.
/// The last two are read off the walls' known lines, so white walls and glass are no problem.
final class ARCornersViewController: ARMeasureViewController {
    private enum Step {
        case corners, ceiling, openings
    }

    private struct Corner {
        let position: simd_float3
        let taps: [simd_float3] // on the walls beside it, when it was hidden
    }

    private struct Opening {
        let kind: String
        let wall: Int // from corner `wall` to the next
        let a: simd_float3
        let b: simd_float3
    }

    private static let near: Float = 0.2 // metres: aiming this close to the first corner means that corner
    private static let apart: Float = 0.2 // two taps closer than this don't say which way a wall runs (as in measure.js)
    private static let narrowest: Float = 0.3 // a door or window
    private static let most = 40 // corners

    private var step = Step.corners
    private var corners: [Corner] = []
    private var hidden = false // the next corner is behind something
    private var taps: [simd_float3] = []
    private var badCorner = false
    private var landed = simd_float3() // where the crosshair really was when it snapped to the first corner
    private var closedAt: simd_float3?
    private var ceiling: Float? // metres
    private var openings: [Opening] = []
    private var opened: (wall: Int, at: simd_float3)? // one side of the opening being tapped
    private var aimedWall = 0

    private var rods: [SCNNode] = []
    private var balls: [SCNNode] = []
    private var hiddenButton: UIButton!
    private var kindPicker: UISegmentedControl!

    override fileprivate func startTracking() {
        step = .corners
        corners.removeAll()
        hidden = false
        taps.removeAll()
        badCorner = false
        closedAt = nil
        ceiling = nil
        openings.removeAll()
        opened = nil
        coaching.activatesAutomatically = true
        super.startTracking()
    }

    // MARK: aiming

    override fileprivate func findSpot(eye: simd_float3) -> Spot? {
        switch step {
        case .corners:
            if hidden { return findWallSpot() }
            guard corners.count < Self.most, let spot = super.findSpot(eye: eye) else {
                return nil
            }
            if corners.count >= 3, let first = corners.first?.position, Self.along(first, spot.position) < Self.near {
                landed = spot.position
                return Spot(position: first, on: "first")
            }
            return spot
        case .ceiling:
            return findCeiling(eye: eye)
        case .openings:
            guard let hit = wallHit(only: opened?.wall), let floorY = floorY,
                  hit.at.y > floorY - 0.3, hit.at.y < (ceiling ?? floorY + 4) + 0.3 else { return nil }
            aimedWall = hit.wall
            return Spot(position: hit.at, on: "wall")
        }
    }

    /// A spot on a wall beside a hidden corner, at any height.
    private func findWallSpot() -> Spot? {
        let centre = CGPoint(x: arView.bounds.midX, y: arView.bounds.midY)
        for target in [ARRaycastQuery.Target.existingPlaneGeometry, .estimatedPlane] {
            guard let query = arView.raycastQuery(from: centre, allowing: target, alignment: .vertical),
                  let hit = arView.session.raycast(query).first else { continue }
            let position = Self.position(hit.worldTransform)
            if Self.usable(position) { return Spot(position: position, on: "wall") }
        }
        return nil
    }

    /// The ceiling ARKit has found, or else the height at which the crosshair meets a wall.
    private func findCeiling(eye: simd_float3) -> Spot? {
        guard let floorY = floorY, let ray = sight() else { return nil }
        let hit = wallHit()
        let under = simd_float3(hit?.at.x ?? eye.x, floorY, hit?.at.z ?? eye.z)
        if let found = ceilingHeight(over: under, eye: eye), hit.map({ $0.at.y > found - Self.snap }) ?? (ray.direction.y > 0.5) {
            return Spot(position: simd_float3(under.x, found, under.z), on: "ceiling")
        }
        guard let top = hit?.at, top.y > floorY + 1.5, top.y < floorY + 6 else { return nil }
        return Spot(position: top, on: "above")
    }

    private func sight() -> (origin: simd_float3, direction: simd_float3)? {
        let centre = CGPoint(x: arView.bounds.midX, y: arView.bounds.midY)
        guard let ray = arView.raycastQuery(from: centre, allowing: .estimatedPlane, alignment: .any) else { return nil }
        return (ray.origin, simd_normalize(ray.direction))
    }

    /// Where the line of sight meets the nearest wall of the outline, or the given one (then never past its ends).
    private func wallHit(only: Int? = nil) -> (wall: Int, at: simd_float3)? {
        guard corners.count >= 3, let ray = sight() else { return nil }
        var best: (wall: Int, at: simd_float3, far: Float)?
        for i in corners.indices where only == nil || only == i {
            let a = corners[i].position
            let b = corners[(i + 1) % corners.count].position
            let run = simd_float2(b.x - a.x, b.z - a.z)
            let length = simd_length(run)
            guard length > 0.05 else { continue }
            let across = simd_float2(-run.y, run.x) / length
            let toward = ray.direction.x * across.x + ray.direction.z * across.y
            guard abs(toward) > 0.05 else { continue }
            let far = ((a.x - ray.origin.x) * across.x + (a.z - ray.origin.z) * across.y) / toward
            guard far > 0, far < 2 * Self.farthest else { continue }
            let p = ray.origin + ray.direction * far
            let part = ((p.x - a.x) * run.x + (p.z - a.z) * run.y) / (length * length)
            guard only != nil || (part >= 0 && part <= 1) else { continue }
            let kept = min(max(part, 0), 1)
            let at = simd_float3(a.x + run.x * kept, p.y, a.z + run.y * kept)
            guard Self.usable(at), far < (best?.far ?? .infinity) else { continue }
            best = (i, at, far)
        }
        return best.map { ($0.wall, $0.at) }
    }

    /// The distance seen from above.
    private static func along(_ a: simd_float3, _ b: simd_float3) -> Float {
        return simd_length(simd_float2(b.x - a.x, b.z - a.z))
    }

    /// Where the walls through a, b and through c, d meet, to draw it. measure.js works it out again from the taps.
    private static func crossing(_ t: [simd_float3], floor: Float) -> simd_float3? {
        let u = simd_normalize(simd_float2(t[1].x - t[0].x, t[1].z - t[0].z))
        let v = simd_normalize(simd_float2(t[3].x - t[2].x, t[3].z - t[2].z))
        let cross = u.x * v.y - u.y * v.x
        guard abs(cross) > 0.1737 else { return nil } // the sine of 10 degrees, rounded up
        let k = ((t[2].x - t[0].x) * v.y - (t[2].z - t[0].z) * v.x) / cross
        let p = simd_float3(t[0].x + k * u.x, floor, t[0].z + k * u.y)
        return usable(p) && simd_distance(p, t[0]) < 2 * farthest ? p : nil
    }

    // MARK: drawing in the room

    override fileprivate func draw(eye: simd_float3) {
        var lines: [(simd_float3, simd_float3, UIColor)] = []
        var spots = corners.map { $0.position } + taps
        for (a, b) in zip(corners, corners.dropFirst()) { lines.append((a.position, b.position, Self.gold)) }
        if let first = corners.first?.position, let last = corners.last?.position {
            if step != .corners {
                lines.append((last, first, Self.gold))
            } else if !hidden, let aim = aim {
                lines.append((last, aim.position, Self.gold))
            }
        }
        if let floorY = floorY {
            func onFloor(_ p: simd_float3) -> simd_float3 { return simd_float3(p.x, floorY + 0.01, p.z) }
            for o in openings { lines.append((onFloor(o.a), onFloor(o.b), Self.found)) }
            if let opened = opened {
                spots.append(opened.at)
                if let aim = aim { lines.append((onFloor(opened.at), onFloor(aim.position), Self.found)) }
            }
            if step == .ceiling, let aim = aim {
                lines.append((onFloor(aim.position), aim.position, aim.on == "ceiling" ? Self.found : Self.gold))
            }
        }

        while rods.count < lines.count {
            let rod = Self.makeLine()
            arView.scene.rootNode.addChildNode(rod)
            rods.append(rod)
        }
        for (i, rod) in rods.enumerated() {
            guard i < lines.count else {
                rod.isHidden = true
                continue
            }
            rod.geometry?.firstMaterial?.diffuse.contents = lines[i].2
            lay(rod, from: lines[i].0, to: lines[i].1, eye: eye)
        }

        while balls.count < spots.count {
            let ball = Self.makeDot()
            arView.scene.rootNode.addChildNode(ball)
            balls.append(ball)
        }
        for (i, ball) in balls.enumerated() {
            ball.isHidden = i >= spots.count
            if i < spots.count { put(ball, at: spots[i], eye: eye) }
        }

        let snapped = aim?.on == "ceiling" || aim?.on == "first"
        if snapped != onCeiling {
            onCeiling = snapped
            aimDot.geometry?.firstMaterial?.diffuse.contents = snapped ? Self.found : Self.gold
            if snapped { UIImpactFeedbackGenerator(style: .rigid).impactOccurred() }
        }
        aimDot.isHidden = aim == nil
        if let aim = aim { put(aimDot, at: aim.position, eye: eye) }
    }

    private func put(_ node: SCNNode, at p: simd_float3, eye: simd_float3) {
        node.simdPosition = p
        node.simdScale = simd_float3(repeating: max(0.4, simd_distance(eye, p)))
    }

    // MARK: controls

    override fileprivate func layOutControls() {
        super.layOutControls()
        hiddenButton = pill(labels.more("cBehind", "Corner is hidden"), background: Self.shade, text: .white) { [weak self] in
            self?.hiddenTapped()
        }
        kindPicker = UISegmentedControl(items: [labels.more("door", "Door"), labels.more("window", "Window")])
        kindPicker.selectedSegmentIndex = 0
        kindPicker.overrideUserInterfaceStyle = .dark
        kindPicker.backgroundColor = Self.shade
        bottom.insertArrangedSubview(hiddenButton, at: 2)
        bottom.insertArrangedSubview(kindPicker, at: 3)
        kindPicker.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        kindPicker.widthAnchor.constraint(greaterThanOrEqualToConstant: 220).isActive = true
    }

    override fileprivate func refresh(warning: String?) {
        // Once there's a corner, everything stays on the screen: the coaching must never hide work already done.
        let coached = coaching.isActive && corners.isEmpty
        show(crosshair, !coached)
        show(bottom, !coached)
        show(doneButton, !coached)
        show(hiddenButton, step == .corners && !corners.isEmpty)
        show(kindPicker, step == .openings && opened == nil)
        title(hiddenButton, hidden ? labels.more("cSeen", "I can see the corner") : labels.more("cBehind", "Corner is hidden"))

        switch step {
        case .corners: title(doneButton, labels.more("next", "Next"))
        case .ceiling: title(doneButton, labels.more("skip", "Skip"))
        case .openings: title(doneButton, labels.done)
        }

        let hint = warning ?? stepHint
        if hintLabel.text != hint { hintLabel.text = hint }
        let length = measured.map { metres -> String in
            let cm = Int(((Double(metres) * 1000).rounded() / 10).rounded(.down))
            return labels.length.replacingOccurrences(of: "{n}", with: String(cm))
        }
        if readoutLabel.text != length { readoutLabel.text = length }
        show(readoutBox, length != nil)

        enable(addButton, aim != nil)
        enable(undoButton, !corners.isEmpty)
        enable(doneButton, step == .corners ? corners.count >= 3 && !hidden : opened == nil)
    }

    private func title(_ button: UIButton, _ text: String) {
        if button.configuration?.title != text { button.configuration?.title = text }
    }

    private var stepHint: String {
        switch step {
        case .corners:
            if badCorner { return labels.more("cBad", "Those walls don't meet in a corner. Tap both walls again.") }
            if hidden {
                return taps.count < 2
                    ? labels.more("cWallA", "Tap two spots, well apart, on the wall you are following.")
                    : labels.more("cWallB", "Now tap two spots, well apart, on the wall after the hidden corner.")
            }
            guard let aim = aim else { return labels.noSurface }
            if aim.on == "first" { return labels.more("cClose", "This is the first corner. Tap Add point to finish the outline.") }
            return corners.isEmpty
                ? labels.more("cFirst", "Start at a corner you can see. Aim where the walls meet the floor, then tap Add point.")
                : labels.more("cNext", "Go round to the next corner, in order. After the last one, tap the first corner again.")
        case .ceiling:
            return aim?.on == "ceiling" ? labels.ceilingFound : labels.more("cCeiling", "Aim where a wall meets the ceiling, or tap Skip.")
        case .openings:
            return opened == nil
                ? labels.more("cOpening", "Choose Door or Window, aim at one side of it, then tap Add point. Tap Done when you have them all.")
                : labels.more("cOpeningEnd", "Now aim at its other side.")
        }
    }

    /// What the number on the screen shows: the wall, the ceiling's height or the opening being aimed at.
    private var measured: Float? {
        guard let aim = aim else { return nil }
        switch step {
        case .corners:
            guard !hidden, let last = corners.last?.position else { return nil }
            return Self.along(last, aim.position)
        case .ceiling:
            return floorY.map { aim.position.y - $0 }
        case .openings:
            return opened.map { Self.along($0.at, aim.position) }
        }
    }

    private func hiddenTapped() {
        guard !finished, step == .corners, !corners.isEmpty else { return }
        hidden.toggle()
        taps.removeAll()
        badCorner = false
        aim = nil
    }

    override fileprivate func addTapped() {
        guard !finished, let spot = aim else { return }
        switch step {
        case .corners:
            if hidden {
                if taps.count % 2 == 1, let last = taps.last, Self.along(last, spot.position) < Self.apart { return }
                badCorner = false
                taps.append(spot.position)
                if taps.count == 4 {
                    if let floorY = floorY, let corner = Self.crossing(taps, floor: floorY) {
                        corners.append(Corner(position: corner, taps: taps))
                        hidden = false
                    } else {
                        badCorner = true
                    }
                    taps.removeAll()
                }
            } else if spot.on == "first" {
                closedAt = landed
                step = .ceiling
            } else {
                if let last = corners.last?.position, Self.along(last, spot.position) < 0.05 { return }
                if corners.isEmpty {
                    floorY = spot.position.y
                    coaching.activatesAutomatically = false // from here on the hints do its job
                    coaching.setActive(false, animated: true)
                }
                corners.append(Corner(position: spot.position, taps: []))
            }
        case .ceiling:
            ceiling = spot.position.y
            step = .openings
        case .openings:
            if let from = opened {
                guard Self.along(from.at, spot.position) >= Self.narrowest else { return }
                openings.append(Opening(kind: kindPicker.selectedSegmentIndex == 1 ? "window" : "door", wall: from.wall, a: from.at, b: spot.position))
                opened = nil
            } else {
                opened = (aimedWall, spot.position)
            }
        }
        aim = nil
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    /// Takes back the last thing done, back through the steps.
    override fileprivate func undoTapped() {
        guard !finished else { return }
        aim = nil
        badCorner = false
        switch step {
        case .openings:
            if opened != nil {
                opened = nil
            } else if !openings.isEmpty {
                openings.removeLast()
            } else {
                ceiling = nil
                step = .ceiling
            }
        case .ceiling:
            closedAt = nil
            step = .corners
        case .corners:
            if !taps.isEmpty {
                taps.removeLast()
            } else if hidden {
                hidden = false
            } else if !corners.isEmpty {
                corners.removeLast()
                if corners.isEmpty { floorY = nil }
            }
        }
    }

    /// Next, Skip or Done: on to the next step, and out after the last.
    override fileprivate func doneTapped() {
        guard !finished, corners.count >= 3 else { return }
        aim = nil
        switch step {
        case .corners:
            if !hidden { step = .ceiling }
        case .ceiling:
            step = .openings
        case .openings:
            if opened == nil { send() }
        }
    }

    private func send() {
        func point(_ p: simd_float3) -> [String: Any] {
            return ["x": Self.cm(p.x), "y": Self.cm(p.y), "z": Self.cm(p.z)]
        }
        var result: [String: Any] = [
            "mode": mode.rawValue,
            "corners": corners.map { c -> [String: Any] in
                var out = point(c.position)
                if !c.taps.isEmpty { out["walls"] = c.taps.map(point) }
                return out
            },
            "openings": openings.map { o -> [String: Any] in
                ["kind": o.kind, "wall": o.wall, "a": point(o.a), "b": point(o.b)]
            },
            "source": "arkit",
            "lidar": ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh)
        ]
        if let closedAt = closedAt { result["close"] = point(closedAt) }
        if let floorY = floorY {
            result["floorY"] = Self.cm(floorY)
            if let ceiling = ceiling { result["height"] = Self.cm(ceiling - floorY) }
        }
        close(.done(result))
    }
}

/// "Will it fit here?": a see-through box at a piece's size, standing on the real floor. It follows the crosshair until
/// Place; then one finger drags it, two fingers turn it, and Turn gives it a quarter turn. Let go near a wall ARKit has
/// found and it lines up with the wall and stands just clear of it, as furniture does. It turns red while it runs more
/// than `give` into a found wall. measure.js checks the same thing again (placedBox), from the walls sent back.
final class ARBoxViewController: ARMeasureViewController {
    private struct Wall {
        let a: simd_float3 // both ends, on the floor
        let b: simd_float3
        let door: Bool
    }

    private static let give: Float = 0.05 // metres a box may seem to go into a wall and still fit (GIVE in measure.js)
    private static let lineUpWithin: Float = 10 * .pi / 180 // a turn this close to a wall's line becomes that line
    private static let pushBack: Float = 0.2 // metres: a box less than this far into a wall moves back out of it
    private static let narrowest: Float = 0.1 // metres: a found wall narrower than this says nothing
    private static let reach: Float = 4 // metres: walls farther than this from the box are left out
    private static let clash = UIColor(red: 0.93, green: 0.36, blue: 0.3, alpha: 1)
    private static let wallColour = UIColor(white: 1, alpha: 0.75)

    private let size: simd_float3 // metres: width, height, depth
    private var placed = false
    private var turnedByHand = false // until then the box faces the phone as it follows the crosshair
    private var centre = simd_float3() // the middle of the box's bottom face
    private var turn: Float = 0 // radians, as yaw in measure.js: the width runs along (cos, sin) in x and z
    private var walls: [Wall] = []
    private var clashing = false
    private var dragOffset: simd_float3? // from where the finger meets the floor to the box's centre
    private var turnFrom: Float = 0

    private let box = SCNNode()
    private let skin = SCNMaterial()
    private let edge = ARMeasureViewController.paint()
    private var wallRods: [SCNNode] = []

    /// "200 × 90 × 80 cm": width, depth and height.
    private lazy var sizeText: String = {
        let n = [self.size.x, self.size.z, self.size.y].map { String(Int((Double($0) * 100).rounded())) }.joined(separator: " × ")
        return self.labels.length.replacingOccurrences(of: "{n}", with: n)
    }()

    init(size: simd_float3, labels: ARMeasureLabels, finish: @escaping (ARMeasureOutcome) -> Void) {
        self.size = size
        super.init(mode: .box, labels: labels, finish: finish)
    }

    required init?(coder: NSCoder) {
        fatalError("ARBoxViewController is made in code")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        build()
        box.isHidden = true
        arView.scene.rootNode.addChildNode(box)
        // On the whole screen, so Apple's coaching view can't catch the touches; the buttons still get their taps.
        let drag = UIPanGestureRecognizer(target: self, action: #selector(dragged(_:)))
        drag.maximumNumberOfTouches = 1
        view.addGestureRecognizer(drag)
        view.addGestureRecognizer(UIRotationGestureRecognizer(target: self, action: #selector(twisted(_:))))
    }

    /// The see-through box and its twelve edges, standing on the middle of its bottom face.
    private func build() {
        let w = size.x, h = size.y, d = size.z
        skin.lightingModel = .constant
        skin.diffuse.contents = Self.gold
        skin.transparency = 0.22
        skin.isDoubleSided = true
        skin.writesToDepthBuffer = false
        skin.readsFromDepthBuffer = false
        let solid = SCNBox(width: CGFloat(w), height: CGFloat(h), length: CGFloat(d), chamferRadius: 0)
        solid.materials = [skin]
        let body = SCNNode(geometry: solid)
        body.simdPosition = simd_float3(0, h / 2, 0)
        box.addChildNode(body)
        for (axis, length) in [(0, w), (1, h), (2, d)] {
            for i in 0..<4 {
                let rod = SCNCylinder(radius: 0.006, height: CGFloat(length))
                rod.materials = [edge]
                let node = SCNNode(geometry: rod)
                let u: Float = i % 2 == 0 ? -0.5 : 0.5
                let v: Float = i < 2 ? -0.5 : 0.5
                switch axis {
                case 0: // across: at the bottom and the top, front and back
                    node.simdOrientation = simd_quatf(angle: .pi / 2, axis: simd_float3(0, 0, 1))
                    node.simdPosition = simd_float3(0, h * (u + 0.5), d * v)
                case 1: // upright, at the four corners
                    node.simdPosition = simd_float3(w * u, h / 2, d * v)
                default: // front to back
                    node.simdOrientation = simd_quatf(angle: .pi / 2, axis: simd_float3(1, 0, 0))
                    node.simdPosition = simd_float3(w * u, h * (v + 0.5), 0)
                }
                box.addChildNode(node)
            }
        }
    }

    override fileprivate func startTracking() {
        placed = false
        turnedByHand = false
        walls.removeAll()
        dragOffset = nil
        coaching.activatesAutomatically = true
        super.startTracking()
    }

    // MARK: aiming and drawing

    override fileprivate func findSpot(eye: simd_float3) -> Spot? {
        return placed ? nil : super.findSpot(eye: eye)
    }

    override fileprivate func draw(eye: simd_float3) {
        if !placed, let aim = aim {
            centre = aim.position
            // Facing the phone, its width across the screen, until the user turns it.
            let ahead = simd_float2(centre.x - eye.x, centre.z - eye.z)
            if !turnedByHand, simd_length(ahead) > 0.05 { turn = atan2(-ahead.x, ahead.y) }
        }
        let shown = placed || aim != nil
        box.isHidden = !shown
        if shown {
            box.simdPosition = centre
            box.simdOrientation = simd_quatf(angle: -turn, axis: simd_float3(0, 1, 0))
        }
        walls = shown ? foundWalls() : []
        let hit = shown && runsIntoWall()
        if hit != clashing {
            clashing = hit
            let colour = hit ? Self.clash : Self.gold
            skin.diffuse.contents = colour
            edge.diffuse.contents = colour
            if hit && placed { UINotificationFeedbackGenerator().notificationOccurred(.warning) }
        }

        // The walls that were found, drawn on the floor (doors in green), so it's clear what the box is checked against.
        while wallRods.count < walls.count {
            let rod = Self.makeLine()
            arView.scene.rootNode.addChildNode(rod)
            wallRods.append(rod)
        }
        for (i, rod) in wallRods.enumerated() {
            guard i < walls.count else {
                rod.isHidden = true
                continue
            }
            rod.geometry?.firstMaterial?.diffuse.contents = walls[i].door ? Self.found : Self.wallColour
            lay(rod, from: walls[i].a, to: walls[i].b, eye: eye)
        }
    }

    /// The upright surfaces ARKit has found near the box, as lines on the floor: only those that come low enough to
    /// meet a box this tall. One ARKit calls a door is marked, for measure.js to warn about.
    private func foundWalls() -> [Wall] {
        let floor = floorY ?? centre.y
        var out: [Wall] = []
        for case let plane as ARPlaneAnchor in arView.session.currentFrame?.anchors ?? [] where plane.alignment == .vertical {
            let t = plane.transform
            let up = simd_float3(t.columns.1.x, t.columns.1.y, t.columns.1.z) // a plane's own y axis is its normal
            guard abs(up.y) < 0.3 else { continue }
            let normal = simd_normalize(simd_float3(up.x, 0, up.z))
            let run = simd_float3(-normal.z, 0, normal.x) // along the wall, level
            let origin = Self.position(t)
            var from = Float.infinity, to = -Float.infinity, lowest = Float.infinity
            for v in plane.geometry.boundaryVertices {
                let p4 = simd_mul(t, simd_float4(v, 1))
                let p = simd_float3(p4.x, p4.y, p4.z)
                let s = simd_dot(p - origin, run)
                from = min(from, s)
                to = max(to, s)
                lowest = min(lowest, p.y)
            }
            guard to - from > Self.narrowest, lowest < floor + size.y else { continue }
            var a = origin + run * from
            var b = origin + run * to
            a.y = floor
            b.y = floor
            guard Self.usable(a), Self.usable(b), Self.distance(centre, a, b) < Self.reach else { continue }
            var door = false
            if case .door = plane.classification { door = true }
            out.append(Wall(a: a, b: b, door: door))
        }
        return out
    }

    /// Whether the box goes more than `give` into a found wall. Doors aren't walls here: measure.js warns about them.
    private func runsIntoWall() -> Bool {
        let c = cos(turn), s = sin(turn)
        let hw = max(size.x / 2 - Self.give, 0.005), hd = max(size.z / 2 - Self.give, 0.005)
        func local(_ p: simd_float3) -> simd_float2 {
            let dx = p.x - centre.x, dz = p.z - centre.z
            return simd_float2(dx * c + dz * s, dz * c - dx * s)
        }
        return walls.contains { !$0.door && Self.crosses(local($0.a), local($0.b), hw, hd) }
    }

    /// Whether the line from a to b passes through the rectangle from -hw to hw across and -hd to hd deep.
    private static func crosses(_ a: simd_float2, _ b: simd_float2, _ hw: Float, _ hd: Float) -> Bool {
        let d = b - a
        var enter: Float = 0, leave: Float = 1
        for (p, q) in [(-d.x, a.x + hw), (d.x, hw - a.x), (-d.y, a.y + hd), (d.y, hd - a.y)] {
            if p == 0 {
                if q < 0 { return false } // parallel to that side, and outside it
            } else if p < 0 {
                enter = max(enter, q / p)
            } else {
                leave = min(leave, q / p)
            }
            if enter > leave { return false }
        }
        return true
    }

    /// How far p is from the line between a and b, seen from above.
    private static func distance(_ p: simd_float3, _ a: simd_float3, _ b: simd_float3) -> Float {
        let ab = simd_float2(b.x - a.x, b.z - a.z), ap = simd_float2(p.x - a.x, p.z - a.z)
        let k = min(max(simd_dot(ap, ab) / max(simd_length_squared(ab), 1e-6), 0), 1)
        return simd_length(ap - ab * k)
    }

    // MARK: moving it

    /// Where a point on the screen meets the floor.
    private func floorPoint(_ at: CGPoint) -> simd_float3? {
        guard let floorY = floorY, let ray = arView.raycastQuery(from: at, allowing: .estimatedPlane, alignment: .any) else { return nil }
        let along = (floorY - ray.origin.y) / ray.direction.y
        let p = ray.origin + ray.direction * along
        guard along > 0, Self.usable(p), simd_distance(ray.origin, p) < Self.farthest else { return nil }
        return p
    }

    /// One finger drags the placed box over the floor, keeping hold of it where the finger started.
    @objc private func dragged(_ g: UIPanGestureRecognizer) {
        guard placed, !finished else { return }
        switch g.state {
        case .began, .changed:
            guard let at = floorPoint(g.location(in: arView)) else { return }
            if let off = dragOffset {
                centre = simd_float3(at.x + off.x, centre.y, at.z + off.z)
            } else {
                dragOffset = centre - at
            }
        default:
            dragOffset = nil
            settle()
        }
    }

    /// Two fingers turn it the way they turn on the screen.
    @objc private func twisted(_ g: UIRotationGestureRecognizer) {
        guard placed, !finished else { return }
        switch g.state {
        case .began:
            turnFrom = turn
            turnedByHand = true
        case .changed:
            turn = turnFrom + Float(g.rotation)
        default:
            settle()
        }
    }

    /// After a move: line up with the nearest wall when nearly square to it, then stand clear of the walls it's
    /// slightly into, as a piece pushed against a wall would.
    private func settle() {
        let near = walls.filter { !$0.door }
            .map { ($0, Self.distance(centre, $0.a, $0.b)) }
            .filter { $0.1 < max(size.x, size.z) }
            .sorted { $0.1 < $1.1 }
        for (wall, _) in near {
            let along = atan2(wall.b.z - wall.a.z, wall.b.x - wall.a.x)
            let off = (along - turn).remainder(dividingBy: .pi / 2)
            if abs(off) < Self.lineUpWithin {
                turn += off
                break
            }
        }
        let c = cos(turn), s = sin(turn)
        let across = simd_float2(c, s) * (size.x / 2), deep = simd_float2(-s, c) * (size.z / 2)
        for (wall, _) in near {
            let run = simd_float2(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
            let length = simd_length(run)
            guard length > 0.05 else { continue }
            let u = run / length
            var n = simd_float2(-u.y, u.x)
            let rel = simd_float2(centre.x - wall.a.x, centre.z - wall.a.z)
            var away = simd_dot(rel, n)
            if away < 0 {
                n = -n
                away = -away
            }
            let reaches = abs(simd_dot(across, n)) + abs(simd_dot(deep, n)) // how far the box sticks out towards it
            let side = abs(simd_dot(across, u)) + abs(simd_dot(deep, u))
            let at = simd_dot(rel, u)
            guard at > -side, at < length + side else { continue } // beside the wall, not past its end
            let into = reaches - away
            if into > 0, into < Self.pushBack {
                centre.x += n.x * into
                centre.z += n.y * into
            }
        }
    }

    // MARK: controls

    override fileprivate func layOutControls() {
        super.layOutControls()
        title(addButton, labels.more("place", "Place"))
        title(undoButton, labels.more("pickUp", "Pick up"))
    }

    private func title(_ button: UIButton, _ text: String) {
        if button.configuration?.title != text { button.configuration?.title = text }
    }

    override fileprivate func refresh(warning: String?) {
        let coached = coaching.isActive && !placed
        show(crosshair, !coached && !placed)
        show(bottom, !coached)
        show(doneButton, !coached)

        let hint: String
        if let warning = warning {
            hint = warning
        } else if placed {
            hint = clashing
                ? labels.more("bHit", "It runs into a wall. Drag it away, or turn it.")
                : labels.more("bMove", "Drag it with one finger and turn it with two, or tap Turn. Tap Done when it stands where it would go.")
        } else {
            hint = aim == nil
                ? labels.more("bAim", "Aim at the floor where it would go.")
                : labels.more("bPut", "Tap Place to put it down here.")
        }
        if hintLabel.text != hint { hintLabel.text = hint }
        if readoutLabel.text != sizeText { readoutLabel.text = sizeText }
        let colour = clashing ? Self.clash : UIColor.white
        if readoutLabel.textColor != colour { readoutLabel.textColor = colour }
        show(readoutBox, true)

        title(addButton, placed ? labels.more("turn", "Turn") : labels.more("place", "Place"))
        enable(addButton, placed || aim != nil)
        enable(undoButton, placed)
        enable(doneButton, placed)
    }

    /// Place, and once it's placed, Turn: a quarter turn.
    override fileprivate func addTapped() {
        guard !finished else { return }
        if placed {
            turn += .pi / 2
            turnedByHand = true
            settle()
        } else {
            guard let spot = aim else { return }
            if floorY == nil { floorY = spot.position.y }
            centre = simd_float3(spot.position.x, floorY ?? spot.position.y, spot.position.z)
            placed = true
            aim = nil
            coaching.activatesAutomatically = false // from here on the hints do its job
            coaching.setActive(false, animated: true)
            settle()
        }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    /// Pick up: it follows the crosshair again, still on the same floor and turned as it was.
    override fileprivate func undoTapped() {
        guard !finished, placed else { return }
        placed = false
        dragOffset = nil
    }

    override fileprivate func doneTapped() {
        guard !finished, placed else { return }
        func point(_ p: simd_float3) -> [String: Any] {
            return ["x": Self.cm(p.x), "y": Self.cm(p.y), "z": Self.cm(p.z)]
        }
        var result: [String: Any] = [
            "mode": mode.rawValue,
            "box": [
                "x": Self.cm(centre.x), "z": Self.cm(centre.z), "yaw": turn.isFinite ? Double(turn) : 0,
                "w": Self.cm(size.x), "d": Self.cm(size.z), "h": Self.cm(size.y)
            ],
            "walls": walls.map { wall -> [String: Any] in
                var out: [String: Any] = ["a": point(wall.a), "b": point(wall.b)]
                if wall.door { out["door"] = true }
                return out
            },
            "source": "arkit",
            "lidar": ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh)
        ]
        if let floorY = floorY { result["floorY"] = Self.cm(floorY) }
        close(.done(result))
    }
}

/// A door or a lift, measured in one go: one side of the opening and then the other at the floor for its width, the top
/// of the opening straight above the second side for its height, and for a lift the back wall at the floor for how deep
/// it is. The phone only finds the points: measure.js works the sizes out from them (doorSizes).
final class ARDoorViewController: ARMeasureViewController {
    private let lift: Bool
    private var taps: [Spot] = [] // one side, the other side, the top, and for a lift the back wall
    private var rods: [SCNNode] = []
    private var balls: [SCNNode] = []

    init(lift: Bool, labels: ARMeasureLabels, finish: @escaping (ARMeasureOutcome) -> Void) {
        self.lift = lift
        super.init(mode: .door, labels: labels, finish: finish)
    }

    required init?(coder: NSCoder) {
        fatalError("ARDoorViewController is made in code")
    }

    private var steps: Int { return lift ? 4 : 3 }

    override fileprivate func startTracking() {
        taps.removeAll()
        coaching.activatesAutomatically = true
        super.startTracking()
    }

    // MARK: aiming

    override fileprivate func findSpot(eye: simd_float3) -> Spot? {
        switch taps.count {
        case 0, 1:
            return super.findSpot(eye: eye) // on the floor; after the first side, carried on to the floor's height
        case 2:
            let centre = CGPoint(x: arView.bounds.midX, y: arView.bounds.midY)
            return findTop(above: taps[1].position, from: centre, eye: eye)
        case 3 where lift:
            return super.findSpot(eye: eye)
        default:
            return nil
        }
    }

    /// The distance seen from above.
    private static func along(_ a: simd_float3, _ b: simd_float3) -> Float {
        return simd_length(simd_float2(b.x - a.x, b.z - a.z))
    }

    /// The point on the door's line, at the floor, nearest to q: where the lift's depth is measured from.
    private func foot(of q: simd_float3) -> simd_float3 {
        let a = taps[0].position, b = taps[1].position
        let run = simd_float2(b.x - a.x, b.z - a.z)
        let k = simd_dot(simd_float2(q.x - a.x, q.z - a.z), run) / max(simd_length_squared(run), 1e-6)
        return simd_float3(a.x + run.x * k, q.y, a.z + run.y * k)
    }

    /// The points so far, then the spot being aimed at while there are more to add.
    private var reached: [simd_float3] {
        var all = taps.map { $0.position }
        if taps.count < steps, let aim = aim { all.append(aim.position) }
        return all
    }

    // MARK: drawing in the room

    override fileprivate func draw(eye: simd_float3) {
        let all = reached
        var lines: [(simd_float3, simd_float3)] = []
        if all.count >= 2 { lines.append((all[0], all[1])) }
        if all.count >= 3 { lines.append((all[1], all[2])) }
        if all.count >= 4 { lines.append((foot(of: all[3]), all[3])) }

        while rods.count < lines.count {
            let rod = Self.makeLine()
            arView.scene.rootNode.addChildNode(rod)
            rods.append(rod)
        }
        for (i, rod) in rods.enumerated() {
            guard i < lines.count else {
                rod.isHidden = true
                continue
            }
            lay(rod, from: lines[i].0, to: lines[i].1, eye: eye)
        }

        while balls.count < taps.count {
            let ball = Self.makeDot()
            arView.scene.rootNode.addChildNode(ball)
            balls.append(ball)
        }
        for (i, ball) in balls.enumerated() {
            ball.isHidden = i >= taps.count
            if i < taps.count { place(ball, at: taps[i].position, eye: eye) }
        }
        aimDot.isHidden = aim == nil
        if let aim = aim { place(aimDot, at: aim.position, eye: eye) }
    }

    private func place(_ node: SCNNode, at p: simd_float3, eye: simd_float3) {
        node.simdPosition = p
        node.simdScale = simd_float3(repeating: max(0.4, simd_distance(eye, p)))
    }

    // MARK: controls

    /// The sizes so far, with the one being aimed at: "82 × 205 cm". Whole cm rounded down, as measure.js does.
    private var readout: String? {
        let all = reached
        var sizes: [Float] = []
        if all.count >= 2 { sizes.append(Self.along(all[0], all[1])) }
        if all.count >= 3 { sizes.append(all[2].y - all[1].y) }
        if all.count >= 4 { sizes.append(Self.along(foot(of: all[3]), all[3])) }
        guard !sizes.isEmpty else { return nil }
        let text = sizes.map { String(Int(((Double(max($0, 0)) * 1000).rounded() / 10).rounded(.down))) }.joined(separator: " × ")
        return labels.length.replacingOccurrences(of: "{n}", with: text)
    }

    override fileprivate func refresh(warning: String?) {
        let full = taps.count >= steps
        let coached = coaching.isActive && taps.isEmpty
        show(crosshair, !coached && !full)
        show(bottom, !coached)
        show(doneButton, !coached)

        let hint: String
        if full {
            hint = labels.ready
        } else if let warning = warning {
            hint = warning
        } else if aim == nil {
            hint = taps.count == 2 ? labels.noTop : labels.noSurface
        } else {
            switch taps.count {
            case 0:
                hint = lift
                    ? labels.more("dLiftFirst", "Aim at the bottom of one side of the lift door, where it meets the floor, then tap Add point.")
                    : labels.more("dFirst", "Aim at the bottom of one side of the doorway, inside the frame, then tap Add point.")
            case 1:
                hint = labels.more("dSecond", "Now the bottom of the other side, straight across.")
            case 2:
                hint = labels.more("dTop", "Now aim at the top of the opening, straight above that side.") // never "ceiling found": it's lower
            default:
                hint = labels.more("dBack", "Now aim inside the lift, where the back wall meets the floor.")
            }
        }
        if hintLabel.text != hint { hintLabel.text = hint }
        let text = readout
        if readoutLabel.text != text { readoutLabel.text = text }
        show(readoutBox, text != nil)

        enable(addButton, aim != nil && !full)
        enable(undoButton, !taps.isEmpty)
        enable(doneButton, full)
    }

    override fileprivate func addTapped() {
        guard !finished, taps.count < steps, let spot = aim else { return }
        if taps.isEmpty {
            floorY = spot.position.y
            coaching.activatesAutomatically = false // from here on the hints do its job
            coaching.setActive(false, animated: true)
        }
        taps.append(spot)
        aim = nil
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    override fileprivate func undoTapped() {
        guard !finished, !taps.isEmpty else { return }
        taps.removeLast()
        aim = nil
        if taps.isEmpty { floorY = nil }
    }

    override fileprivate func doneTapped() {
        guard !finished, taps.count >= steps else { return }
        var result: [String: Any] = [
            "mode": mode.rawValue,
            "kind": lift ? "lift" : "door",
            "points": taps.map { p -> [String: Any] in
                ["x": Self.cm(p.position.x), "y": Self.cm(p.position.y), "z": Self.cm(p.position.z), "on": p.on]
            },
            "source": "arkit",
            "lidar": ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh)
        ]
        if let floorY = floorY { result["floorY"] = Self.cm(floorY) }
        close(.done(result))
    }
}

/// A round table or a pillar, by three taps round its edge: on the table top's edge, or where the pillar meets the
/// floor. The first tap fixes the height; the other two land at that height wherever the phone points, through
/// anything in the way. A ring through the taps shows the circle as it's found. measure.js works out the size
/// (roundThing); this only draws it.
final class ARCircleViewController: ARMeasureViewController {
    private var taps: [Spot] = []
    private var rods: [SCNNode] = [] // the ring, in short straight pieces
    private var balls: [SCNNode] = []
    private static let pieces = 48

    init(labels: ARMeasureLabels, finish: @escaping (ARMeasureOutcome) -> Void) {
        super.init(mode: .circle, labels: labels, finish: finish)
    }

    required init?(coder: NSCoder) {
        fatalError("ARCircleViewController is made in code")
    }

    override fileprivate func startTracking() {
        taps.removeAll()
        coaching.activatesAutomatically = true
        super.startTracking()
    }

    // MARK: aiming

    override fileprivate func findSpot(eye: simd_float3) -> Spot? {
        return taps.count < 3 ? super.findSpot(eye: eye) : nil
    }

    /// The taps so far, then the spot being aimed at while there are more to add.
    private var reached: [simd_float3] {
        var all = taps.map { $0.position }
        if taps.count < 3, let aim = aim { all.append(aim.position) }
        return all
    }

    /// The circle through three points, seen from above, at the first one's height: its middle and radius.
    /// The same sum as circleFrom3() in measure.js. Nil when they're nearly in a line.
    private static func circle(_ a: simd_float3, _ b: simd_float3, _ c: simd_float3) -> (centre: simd_float3, radius: Float)? {
        let bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z
        let k = 2 * (bx * cz - bz * cx)
        guard abs(k) > 1e-6 else { return nil }
        let bb = bx * bx + bz * bz, cc = cx * cx + cz * cz
        let x = (cz * bb - bz * cc) / k, z = (bx * cc - cx * bb) / k
        let radius = (x * x + z * z).squareRoot()
        guard radius > 0.02, radius < 4 else { return nil }
        return (simd_float3(a.x + x, a.y, a.z + z), radius)
    }

    private var found: (centre: simd_float3, radius: Float)? {
        let all = reached
        return all.count == 3 ? Self.circle(all[0], all[1], all[2]) : nil
    }

    /// The floor's height: the lowest floor ARKit has found, or, on a phone that can't tell a floor from a table,
    /// the lowest level surface. Nil when it has found none.
    private func groundY() -> Float? {
        guard let anchors = arView.session.currentFrame?.anchors else { return nil }
        let level = anchors.compactMap { $0 as? ARPlaneAnchor }.filter { $0.alignment == .horizontal }
        let floors = ARPlaneAnchor.isClassificationSupported ? level.filter { plane in
            if case .floor = plane.classification { return true }
            return false
        } : level
        return floors.map { $0.transform.columns.3.y }.min()
    }

    // MARK: drawing in the room

    override fileprivate func draw(eye: simd_float3) {
        var lines: [(simd_float3, simd_float3)] = []
        if let circle = found {
            let ring = (0...Self.pieces).map { i -> simd_float3 in
                let a = Float(i) / Float(Self.pieces) * 2 * Float.pi
                return circle.centre + simd_float3(cos(a) * circle.radius, 0, sin(a) * circle.radius)
            }
            for i in 0..<Self.pieces { lines.append((ring[i], ring[i + 1])) }
        } else {
            let all = reached
            if all.count >= 2 { lines.append((all[0], all[1])) }
        }

        while rods.count < lines.count {
            let rod = Self.makeLine()
            arView.scene.rootNode.addChildNode(rod)
            rods.append(rod)
        }
        for (i, rod) in rods.enumerated() {
            guard i < lines.count else {
                rod.isHidden = true
                continue
            }
            lay(rod, from: lines[i].0, to: lines[i].1, eye: eye)
        }

        while balls.count < taps.count {
            let ball = Self.makeDot()
            arView.scene.rootNode.addChildNode(ball)
            balls.append(ball)
        }
        for (i, ball) in balls.enumerated() {
            ball.isHidden = i >= taps.count
            if i < taps.count { place(ball, at: taps[i].position, eye: eye) }
        }
        aimDot.isHidden = aim == nil
        if let aim = aim { place(aimDot, at: aim.position, eye: eye) }
    }

    private func place(_ node: SCNNode, at p: simd_float3, eye: simd_float3) {
        node.simdPosition = p
        node.simdScale = simd_float3(repeating: max(0.4, simd_distance(eye, p)))
    }

    // MARK: controls

    override fileprivate func refresh(warning: String?) {
        let full = taps.count >= 3
        let coached = coaching.isActive && taps.isEmpty
        show(crosshair, !coached && !full)
        show(bottom, !coached)
        show(doneButton, !coached)

        let hint: String
        if full {
            hint = found == nil ? labels.more("rLine", "Those points are almost in a line. Undo, and spread them round the edge.") : labels.ready
        } else if let warning = warning {
            hint = warning
        } else if aim == nil {
            hint = labels.noSurface
        } else {
            switch taps.count {
            case 0: hint = labels.more("rFirst", "Aim at the edge of the table top, or where the pillar meets the floor, then tap Add point.")
            case 1: hint = labels.more("rNext", "Now another point on the edge, about a third of the way round.")
            default: hint = labels.more("rLast", "And one more, another third of the way round.")
            }
        }
        if hintLabel.text != hint { hintLabel.text = hint }
        // "92 cm across", rounded up as measure.js does.
        var text: String? = nil
        if let circle = found {
            let across = String(Int(((Double(circle.radius) * 2000).rounded() / 10).rounded(.up)))
            text = labels.more("rAcross", "{n} cm across").replacingOccurrences(of: "{n}", with: across)
        }
        if readoutLabel.text != text { readoutLabel.text = text }
        show(readoutBox, text != nil)

        enable(addButton, aim != nil && !full)
        enable(undoButton, !taps.isEmpty)
        enable(doneButton, full && found != nil)
    }

    override fileprivate func addTapped() {
        guard !finished, taps.count < 3, let spot = aim else { return }
        if let last = taps.last, simd_distance(last.position, spot.position) < 0.02 { return } // the same spot twice
        if taps.isEmpty {
            floorY = spot.position.y // the other taps land at this height
            coaching.activatesAutomatically = false
            coaching.setActive(false, animated: true)
        }
        taps.append(spot)
        aim = nil
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    override fileprivate func undoTapped() {
        guard !finished, !taps.isEmpty else { return }
        taps.removeLast()
        aim = nil
        if taps.isEmpty { floorY = nil }
    }

    override fileprivate func doneTapped() {
        guard !finished, taps.count >= 3, found != nil else { return }
        var result: [String: Any] = [
            "mode": mode.rawValue,
            "points": taps.map { p -> [String: Any] in
                ["x": Self.cm(p.position.x), "y": Self.cm(p.position.y), "z": Self.cm(p.position.z), "on": p.on]
            },
            "source": "arkit",
            "lidar": ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh)
        ]
        if let ground = groundY() { result["ground"] = Self.cm(ground) }
        close(.done(result))
    }
}

// MARK: - Step inside

/// The planned room, as public/js/meshpack.js packs it: plain meshes in the room's 3D frame (plan cm: x across, y up,
/// z down the plan), merged per piece (or part: the walkable "floor", the "ground" outside) and material. With it come
/// what to say about each piece, where to start (a step in from the door, as public/js/walk.js's startSpot), the
/// room's outline, and a small map of it with where on the map plan (x, y) is.
struct ARWalkRoom {
    let nodes: [SCNNode]
    let pieces: [String: (name: String, line: String)]
    let start: simd_float3 // plan x, plan y (cm), and which way you face: walk.js's yaw
    let outline: [simd_float2] // cm, on the plan
    let hold: Float // cm: how high the phone is taken to be held until the floor is found
    let sky: UIColor
    let map: UIImage?
    let mapFrame: simd_float4 // scale, ox, oy, size: plan (x, y) is at (ox + x·scale, oy + y·scale) on the map

    init?(_ given: JSObject) {
        guard let start = given["start"] as? JSObject, let x = Self.number(start["x"]), let y = Self.number(start["y"]),
              let yaw = Self.number(start["yaw"]) else { return nil }
        self.start = simd_float3(Float(x), Float(y), Float(yaw))
        let corners = ((given["outline"] as? JSArray) ?? []).compactMap { Self.point($0) }
        guard corners.count >= 3 else { return nil }
        outline = corners
        hold = Float(Self.number(given["hold"]) ?? 145)
        sky = Self.colour(given["sky"]) ?? UIColor(white: 0.9, alpha: 1)
        map = Self.bytes(given["map"]).flatMap { UIImage(data: $0, scale: 2) }
        let frame = (given["mapFrame"] as? JSObject) ?? [:]
        mapFrame = simd_float4(Float(Self.number(frame["scale"]) ?? 0), Float(Self.number(frame["ox"]) ?? 0),
                               Float(Self.number(frame["oy"]) ?? 0), Float(Self.number(frame["size"]) ?? 0))
        var said: [String: (name: String, line: String)] = [:]
        for (u, value) in (given["pieces"] as? JSObject) ?? [:] {
            if let pair = value as? JSArray, pair.count == 2, let name = pair[0] as? String, let line = pair[1] as? String {
                said[u] = (name, line)
            }
        }
        pieces = said
        let textures: [UIImage?] = ((given["textures"] as? JSArray) ?? []).map { value -> UIImage? in
            guard let data = Self.bytes(value) else { return nil }
            return UIImage(data: data)
        }
        let materials = ((given["materials"] as? JSArray) ?? []).map { Self.material(($0 as? JSObject) ?? [:], textures: textures) }
        var made: [SCNNode] = []
        for value in (given["meshes"] as? JSArray) ?? [] {
            guard let mesh = value as? JSObject, let p = Self.bytes(mesh["p"]), let n = Self.bytes(mesh["n"]),
                  let t = Self.bytes(mesh["t"]), let i = Self.bytes(mesh["i"]) else { continue }
            let count = p.count / 12
            guard count >= 3, p.count == count * 12, n.count == count * 12, t.count == count * 8, i.count >= 12, i.count % 12 == 0 else { continue }
            let vertices = SCNGeometrySource(data: p, semantic: .vertex, vectorCount: count, usesFloatComponents: true,
                                             componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12)
            let normals = SCNGeometrySource(data: n, semantic: .normal, vectorCount: count, usesFloatComponents: true,
                                            componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12)
            let uvs = SCNGeometrySource(data: t, semantic: .texcoord, vectorCount: count, usesFloatComponents: true,
                                        componentsPerVector: 2, bytesPerComponent: 4, dataOffset: 0, dataStride: 8)
            let faces = SCNGeometryElement(data: i, primitiveType: .triangles, primitiveCount: i.count / 12, bytesPerIndex: 4)
            let geometry = SCNGeometry(sources: [vertices, normals, uvs], elements: [faces])
            let which = Int(Self.number(mesh["m"]) ?? -1)
            let (material, seeThrough) = materials.indices.contains(which) ? materials[which] : (SCNMaterial(), false)
            geometry.materials = [material]
            let node = SCNNode(geometry: geometry)
            node.name = mesh["u"] as? String
            if seeThrough { node.renderingOrder = 10 } // after everything solid, as three.js draws them
            made.append(node)
        }
        guard !made.isEmpty else { return nil }
        nodes = made
    }

    private static func number(_ value: Any?) -> Double? {
        if let n = value as? NSNumber { return n.doubleValue }
        if let d = value as? Double { return d }
        if let i = value as? Int { return Double(i) }
        if let f = value as? Float { return Double(f) }
        return nil
    }

    private static func bytes(_ value: Any?) -> Data? {
        return (value as? String).flatMap { Data(base64Encoded: $0) }
    }

    private static func point(_ value: Any?) -> simd_float2? {
        guard let pair = value as? JSArray, pair.count == 2, let x = number(pair[0]), let y = number(pair[1]) else { return nil }
        return simd_float2(Float(x), Float(y))
    }

    private static func colour(_ value: Any?) -> UIColor? {
        guard let rgb = value as? JSArray, rgb.count == 3 else { return nil }
        let c = rgb.compactMap { number($0) }
        guard c.count == 3 else { return nil }
        return UIColor(red: CGFloat(c[0]), green: CGFloat(c[1]), blue: CGFloat(c[2]), alpha: 1)
    }

    /// One of meshpack.js's materials, and whether it's see-through.
    private static func material(_ given: JSObject, textures: [UIImage?]) -> (SCNMaterial, Bool) {
        let m = SCNMaterial()
        let flat = (given["flat"] as? Bool) ?? false
        let blend = (given["blend"] as? Bool) ?? false
        let tint = colour(given["c"]) ?? .white
        m.lightingModel = flat ? .constant : .physicallyBased
        let which = Int(number(given["t"]) ?? -1)
        if textures.indices.contains(which), let image = textures[which] {
            m.diffuse.contents = image
            m.diffuse.wrapS = .repeat
            m.diffuse.wrapT = .repeat
            m.multiply.contents = tint // three.js tints a texture by the material's colour
        } else {
            m.diffuse.contents = tint
        }
        if !flat {
            m.roughness.contents = NSNumber(value: number(given["r"]) ?? 0.8)
            m.metalness.contents = NSNumber(value: number(given["mt"]) ?? 0)
            if let glow = colour(given["e"]) { m.emission.contents = glow }
        }
        m.transparency = CGFloat(number(given["o"]) ?? 1)
        if blend { m.blendMode = .alpha }
        m.writesToDepthBuffer = (given["depth"] as? Bool) ?? true
        m.isDoubleSided = (given["two"] as? Bool) ?? false
        return (m, blend)
    }

    /// Whether a spot on the plan is inside the room's walls.
    func inside(_ p: simd_float2) -> Bool {
        var inside = false
        var j = outline.count - 1
        for i in 0..<outline.count {
            let a = outline[i], b = outline[j]
            if (a.y > p.y) != (b.y > p.y), p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x { inside.toggle() }
            j = i
        }
        return inside
    }

    /// A spot moved clear of the walls, as walk.js's keepInside does for a spot inside the room.
    func keepInside(_ p: simd_float2, clear: Float = 30) -> simd_float2 {
        var q = p
        for _ in 0..<12 {
            var moved = false
            for i in 0..<outline.count {
                let a = outline[i], b = outline[(i + 1) % outline.count], ab = b - a
                let k = simd_length_squared(ab) > 0 ? max(0, min(1, simd_dot(q - a, ab) / simd_length_squared(ab))) : 0
                let near = a + ab * k, d = simd_distance(q, near)
                if d < clear - 0.01, d > 0.01 {
                    q = near + (q - near) / d * clear
                    moved = true
                }
            }
            if !moved { break }
        }
        return q
    }
}

/// Where the room is laid in the phone's frame, in cm: phone = R(yaw)·room + (x, y, z), R turning about the upright;
/// y is the floor's height. The sums of public/js/roomwalk.js, where they're tested.
struct ARWalkPlacing {
    var yaw: Float
    var x: Float
    var y: Float
    var z: Float

    /// Which way a direction points along the floor, as walk.js's yaw: 0 down -z, positive anticlockwise from above.
    static func heading(_ dx: Float, _ dz: Float) -> Float {
        return atan2(-dx, -dz)
    }

    /// The placing, turned by yaw, that puts plan spot `at` under the phone at `eye`, with the floor at `floor`.
    static func anchor(yaw: Float, eye: simd_float3, at p: simd_float2, floor: Float) -> ARWalkPlacing {
        let c = cos(yaw), s = sin(yaw)
        return ARWalkPlacing(yaw: atan2(sin(yaw), cos(yaw)), x: eye.x - (p.x * c + p.y * s), y: floor, z: eye.z - (-p.x * s + p.y * c))
    }

    /// Where the phone at `eye` is on the plan.
    func inRoom(_ eye: simd_float3) -> simd_float2 {
        let c = cos(yaw), s = sin(yaw), dx = eye.x - x, dz = eye.z - z
        return simd_float2(dx * c - dz * s, dx * s + dz * c)
    }
}

/// "Step inside": the planned room all round you at its real size, moving as you walk with the phone, as in VR.
/// ARKit tracks the phone; the room is laid round it at the start (you standing a step in from its door, looking where
/// the phone looks) and drawn in its own SceneKit view, so the camera's picture is never seen. Tapping the floor jumps
/// there, the turn buttons turn on the spot, and pointing at a piece shows its name, size and fit. Nothing is tapped
/// to line it up. Closing it is how it ends: it resolves as cancelled. Chrome on Android does the same in
/// public/js/walkxr.js.
final class ARWalkViewController: ARMeasureViewController {
    private let room: ARWalkRoom
    private let vr = SCNView(frame: .zero)
    private let eyeNode = SCNNode()
    private let roomNode = SCNNode()
    private var placing: ARWalkPlacing?
    private var ground: Float? // cm: the floor's height in the phone's frame, once ARKit has found it
    private var eye = simd_float3(repeating: 0) // cm
    private var facing = simd_float3(0, 0, -1)
    private var pointed: String?
    private var outsideRoom = false
    private var frames = 0
    private var turnRight: UIButton?
    private var mapView: UIImageView?
    private let marker = UIView(frame: CGRect(x: 0, y: 0, width: 28, height: 28))
    private static let turnStep: Float = 45 // degrees: one turn
    private static let below: Float = 80 // cm: a flat surface at least this far under the phone is taken for the floor

    init(room: ARWalkRoom, labels: ARMeasureLabels, finish: @escaping (ARMeasureOutcome) -> Void) {
        self.room = room
        super.init(mode: .walk, labels: labels, finish: finish)
    }

    required init?(coder: NSCoder) {
        fatalError("ARWalkViewController is made in code")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        coaching.goal = .tracking // nothing to find: the phone only has to know where it is
        arView.isHidden = true // the session runs on; the room is drawn in its own view instead of over the camera

        let scene = SCNScene()
        scene.background.contents = room.sky
        scene.lightingEnvironment.contents = Self.sky(room.sky)
        scene.lightingEnvironment.intensity = 1.2
        let camera = SCNCamera()
        camera.zNear = 0.02
        camera.zFar = 80
        eyeNode.camera = camera
        scene.rootNode.addChildNode(eyeNode)
        let soft = SCNNode()
        soft.light = SCNLight()
        soft.light?.type = .ambient
        soft.light?.intensity = 420
        scene.rootNode.addChildNode(soft)
        let sun = SCNNode()
        sun.light = SCNLight()
        sun.light?.type = .directional
        sun.light?.intensity = 850
        sun.simdEulerAngles = simd_float3(-1.0, -0.6, 0)
        scene.rootNode.addChildNode(sun)
        roomNode.simdScale = simd_float3(repeating: 0.01) // the room comes in cm
        roomNode.isHidden = true
        for node in room.nodes { roomNode.addChildNode(node) }
        scene.rootNode.addChildNode(roomNode)

        vr.scene = scene
        vr.pointOfView = eyeNode
        vr.backgroundColor = room.sky
        vr.antialiasingMode = .multisampling4X
        vr.rendersContinuously = true
        vr.isPlaying = true
        vr.frame = view.bounds
        vr.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        vr.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped(_:))))
        view.insertSubview(vr, aboveSubview: arView)

        // The buttons: Turn left and Turn right (round icons, named for VoiceOver) round Back to the door.
        // (Undo and Add point, given new jobs.)
        let lightText = UIColor.white
        var left = undoButton.configuration
        left?.title = nil
        left?.image = UIImage(systemName: "arrow.counterclockwise")
        left?.cornerStyle = .capsule
        undoButton.configuration = left
        undoButton.accessibilityLabel = labels.more("wTurnL", "Turn left")
        var back = addButton.configuration
        back?.title = labels.more("wBack", "Back to the door")
        back?.baseBackgroundColor = Self.shade
        back?.baseForegroundColor = lightText
        addButton.configuration = back
        let right = pill("", background: Self.shade, text: lightText) { [weak self] in self?.turn(-Self.turnStep) }
        right.configuration?.title = nil
        right.configuration?.image = UIImage(systemName: "arrow.clockwise")
        right.configuration?.cornerStyle = .capsule
        right.accessibilityLabel = labels.more("wTurnR", "Turn right")
        right.setContentHuggingPriority(.required, for: .horizontal)
        right.setContentCompressionResistancePriority(.required, for: .horizontal)
        (addButton.superview as? UIStackView)?.addArrangedSubview(right)
        turnRight = right
        readoutLabel.font = UIFontMetrics.default.scaledFont(for: .systemFont(ofSize: 22, weight: .semibold)) // a name, not a number

        // The small map of where you are.
        if let image = room.map, room.mapFrame.w > 0 {
            let map = UIImageView(image: image)
            map.frame = CGRect(x: 0, y: 0, width: CGFloat(room.mapFrame.w), height: CGFloat(room.mapFrame.w))
            map.layer.cornerRadius = 12
            map.clipsToBounds = true
            map.isUserInteractionEnabled = false
            map.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(map)
            NSLayoutConstraint.activate([
                map.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 10),
                map.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -14),
                map.widthAnchor.constraint(equalToConstant: CGFloat(room.mapFrame.w)),
                map.heightAnchor.constraint(equalToConstant: CGFloat(room.mapFrame.w))
            ])
            let wedge = CAShapeLayer()
            let path = UIBezierPath()
            path.move(to: CGPoint(x: 14, y: 14))
            path.addLine(to: CGPoint(x: 7, y: 2))
            path.addArc(withCenter: CGPoint(x: 14, y: 14), radius: 14, startAngle: -2.09, endAngle: -1.05, clockwise: true)
            path.close()
            wedge.path = path.cgPath
            wedge.fillColor = Self.gold.withAlphaComponent(0.55).cgColor
            let dot = CAShapeLayer()
            dot.path = UIBezierPath(ovalIn: CGRect(x: 10, y: 10, width: 8, height: 8)).cgPath
            dot.fillColor = Self.gold.cgColor
            dot.strokeColor = UIColor(white: 0.1, alpha: 1).cgColor
            dot.lineWidth = 1.5
            marker.layer.addSublayer(wedge)
            marker.layer.addSublayer(dot)
            marker.isHidden = true
            map.addSubview(marker)
            mapView = map
        }
        refresh(warning: labels.starting)
    }

    /// Starts from nothing, as after an interruption: the room is laid round the phone again, at its door.
    override fileprivate func startTracking() {
        placing = nil
        ground = nil
        pointed = nil
        outsideRoom = false
        roomNode.isHidden = true
        let configuration = ARWorldTrackingConfiguration()
        configuration.planeDetection = [.horizontal] // only to find the floor's height
        arView.session.run(configuration, options: [.resetTracking, .removeExistingAnchors])
    }

    // MARK: following the phone

    override func session(_ session: ARSession, didUpdate frame: ARFrame) {
        guard !finished else { return }
        let warning = trackingWarning(frame)
        // The view is the phone's, as the screen is turned.
        let orientation = view.window?.windowScene?.interfaceOrientation ?? .portrait
        eyeNode.simdTransform = frame.camera.viewMatrix(for: orientation).inverse
        let size = vr.bounds.size
        if size.width > 0, size.height > 0 {
            eyeNode.camera?.projectionTransform = SCNMatrix4(frame.camera.projectionMatrix(for: orientation, viewportSize: size, zNear: 0.02, zFar: 80))
        }
        let t = frame.camera.transform
        eye = simd_float3(t.columns.3.x, t.columns.3.y, t.columns.3.z) * 100
        facing = simd_float3(-t.columns.2.x, -t.columns.2.y, -t.columns.2.z)
        if warning == nil {
            findFloor(frame)
            if placing == nil {
                placing = startPlacing()
                apply()
            }
        }
        if let p = placing {
            let at = p.inRoom(eye)
            outsideRoom = !room.inside(at)
            let yaw = ARWalkPlacing.heading(facing.x, facing.z) - p.yaw
            let f = room.mapFrame
            marker.center = CGPoint(x: CGFloat(f.y + at.x * f.x), y: CGFloat(f.z + at.y * f.x))
            marker.transform = CGAffineTransform(rotationAngle: CGFloat(-yaw))
            frames += 1
            if frames % 5 == 0 { pointed = pieceAhead() }
        }
        refresh(warning: warning)
    }

    /// The floor's height: the lowest flat surface ARKit has found well under the phone. Until then the phone is
    /// taken to be held `hold` cm up.
    private func findFloor(_ frame: ARFrame) {
        var lowest = ground
        for case let plane as ARPlaneAnchor in frame.anchors where plane.alignment == .horizontal {
            let y = simd_mul(plane.transform, simd_float4(plane.center, 1)).y * 100
            guard y < eye.y - Self.below else { continue }
            if lowest == nil || y < lowest! - 2 { lowest = y }
        }
        guard let floor = lowest, floor != ground else { return }
        ground = floor
        if placing != nil {
            placing?.y = floor
            apply()
        }
    }

    private func startPlacing() -> ARWalkPlacing {
        let yaw = ARWalkPlacing.heading(facing.x, facing.z) - room.start.z
        return ARWalkPlacing.anchor(yaw: yaw, eye: eye, at: simd_float2(room.start.x, room.start.y), floor: ground ?? eye.y - room.hold)
    }

    private func apply() {
        guard let p = placing else { return }
        roomNode.simdPosition = simd_float3(p.x, p.y, p.z) / 100
        roomNode.simdEulerAngles = simd_float3(0, p.yaw, 0)
        roomNode.isHidden = false
    }

    /// A turn on the spot: positive turns you left, as a step-turn in VR does.
    private func turn(_ deg: Float) {
        guard let p = placing, !finished else { return }
        placing = ARWalkPlacing.anchor(yaw: p.yaw - deg * .pi / 180, eye: eye, at: p.inRoom(eye), floor: p.y)
        apply()
    }

    override fileprivate func undoTapped() {
        turn(Self.turnStep)
    }

    override fileprivate func addTapped() {
        guard placing != nil, !finished else { return }
        placing = startPlacing()
        apply()
    }

    /// A tap on the floor jumps there: you stay where you are in the real room and the room moves under you.
    @objc private func tapped(_ gesture: UITapGestureRecognizer) {
        guard let p = placing, !finished else { return }
        let hits = vr.hitTest(gesture.location(in: vr), options: [.rootNode: roomNode, .searchMode: SCNHitTestSearchMode.closest.rawValue])
        guard let hit = hits.first, hit.node.name == "floor" else { return }
        let local = roomNode.simdConvertPosition(hit.simdWorldCoordinates, from: nil) // cm, on the plan as (x, z)
        placing = ARWalkPlacing.anchor(yaw: p.yaw, eye: eye, at: room.keepInside(simd_float2(local.x, local.z)), floor: p.y)
        apply()
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    private func pieceAhead() -> String? {
        let centre = CGPoint(x: vr.bounds.midX, y: vr.bounds.midY)
        let hits = vr.hitTest(centre, options: [.rootNode: roomNode, .searchMode: SCNHitTestSearchMode.closest.rawValue])
        guard let name = hits.first?.node.name, room.pieces[name] != nil else { return nil }
        return name
    }

    override fileprivate func draw(eye: simd_float3) {}

    override fileprivate func refresh(warning: String?) {
        let placed = placing != nil
        let coached = coaching.isActive
        show(doneButton, false) // closing is how it ends
        show(crosshair, placed && !coached)
        show(bottom, !coached)
        if let map = mapView { show(map, placed && !coached) }
        show(marker, placed)

        let piece = placed ? pointed.flatMap { room.pieces[$0] } : nil
        let hint: String
        if let warning = warning {
            hint = warning
        } else if !placed {
            hint = labels.starting
        } else if outsideRoom {
            hint = labels.more("wOut", "You've walked out through a wall. Turn round, or tap the floor to jump back in.")
        } else {
            hint = piece?.line ?? labels.more("wWalk", "Walk to move round the room. Tap the floor to jump there.")
        }
        if hintLabel.text != hint { hintLabel.text = hint }
        let name = piece?.name
        if readoutLabel.text != name { readoutLabel.text = name }
        show(readoutBox, name != nil)
        enable(undoButton, placed)
        enable(addButton, placed)
        if let right = turnRight { enable(right, placed) }
    }

    /// A soft sky over warm ground, for what shiny things reflect.
    private static func sky(_ top: UIColor) -> UIImage {
        let size = CGSize(width: 64, height: 32)
        return UIGraphicsImageRenderer(size: size).image { context in
            let colours = [top.cgColor, UIColor(white: 0.96, alpha: 1).cgColor, UIColor(red: 0.62, green: 0.55, blue: 0.47, alpha: 1).cgColor] as CFArray
            if let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colours, locations: [0, 0.5, 0.56]) {
                context.cgContext.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: 0, y: size.height), options: [])
            }
        }
    }
}

// MARK: - Auto Scan

/// What public/js/autoscan.js (liveView) made of the scan so far, in cm on the floor (x, z): the walls seen, the outline
/// once there is one, the sides of it never seen, and whether it's closed. `time` is when it came (CACurrentMediaTime).
struct ARAutoScanView {
    let walls: [(simd_float2, simd_float2)]
    let outline: [simd_float2]
    let gaps: [(simd_float2, simd_float2)]
    let closed: Bool
    let time: TimeInterval

    init(walls: JSArray, outline: JSArray, gaps: JSArray, closed: Bool, time: TimeInterval) {
        self.walls = walls.compactMap { Self.segment($0) }
        self.outline = outline.compactMap { Self.point($0) }
        self.gaps = gaps.compactMap { Self.segment($0) }
        self.closed = closed
        self.time = time
    }

    private static func number(_ value: Any?) -> Float? {
        var v: Double?
        if let n = value as? NSNumber {
            v = n.doubleValue
        } else if let d = value as? Double {
            v = d
        } else if let i = value as? Int {
            v = Double(i)
        }
        guard let x = v, x.isFinite else { return nil }
        return Float(x)
    }

    private static func point(_ value: Any?) -> simd_float2? {
        guard let pair = value as? [Any], pair.count == 2, let x = number(pair[0]), let z = number(pair[1]) else { return nil }
        return simd_float2(x, z)
    }

    private static func segment(_ value: Any?) -> (simd_float2, simd_float2)? {
        guard let four = value as? [Any], four.count == 4, let x1 = number(four[0]), let z1 = number(four[1]),
              let x2 = number(four[2]), let z2 = number(four[3]) else { return nil }
        return (simd_float2(x1, z1), simd_float2(x2, z2))
    }
}

/// Auto Scan (docs/AUTOSCAN-PLAN.md, steps 1 and 2), for phones without LiDAR: the user walks slowly round the room
/// pointing at the tops of the walls, and the room draws itself. Nothing is tapped. Swift only gathers what ARKit sees:
/// the floor and the ceiling, the upright planes, the feature points high up, where the phone went, and keyframes
/// (small pictures with their camera, kept on the phone for the later steps). public/js/autoscan.js finds the walls:
/// every second and a half this screen sends it what it has (the "autoscan" event), and it answers with the walls so
/// far (autoscanView), drawn on the small plan. Without an answer the scan still works: Done sends everything anyway.
///
/// The ring at the bottom turns with the phone, so its top is always the way the phone faces: a slice fills once the
/// phone has faced that way for a moment, and the arrow in it points to what's still to see.
final class ARAutoScanViewController: ARMeasureViewController {
    private struct Plane {
        let kind: String
        let a: simd_float2 // metres, on the floor (x, z): one end and the other
        let b: simd_float2
        let low: Float // metres: its lowest and highest point
        let high: Float
    }

    private struct Keyframe {
        let file: String
        let time: TimeInterval
        let pose: simd_float4x4
        let intrinsics: simd_float3x3 // for the saved picture's size
        let width: Int
        let height: Int
        let sharpness: Float
    }

    private static let sliceCount = 24 // the ring: a slice for every 15° the phone can face
    private static let dwellTime: Double = 0.35 // seconds facing a slice before it fills
    private static let liveEvery: Double = 1.5 // seconds between the walls being worked out again
    private static let keyTurn: Float = 15 * .pi / 180 // a keyframe every 15° turned
    private static let keyMove: Float = 0.5 // or every half metre walked
    private static let mostPoints = 60000
    private static let mostKeyframes = 400
    private static let trailStep: Float = 0.25 // metres between the spots kept of where the phone went
    private static let pictureSize: CGFloat = 512
    private static let tooNear: Float = 0.5 // metres to the wall ahead
    private static let tooFast: Float = 1.2 // radians a second
    private static let walkingFast: Float = 0.9 // metres a second
    private static let fullAt = 0.9 // of the ring, for the scan to finish by itself
    private static let pictures = CIContext()

    private let send: ([String: Any]) -> Void
    private var dwell = [Double](repeating: 0, count: ARAutoScanViewController.sliceCount)
    private var heard: [UInt64: simd_float3] = [:] // ARKit's feature points by its own ids: later sightings refine them
    private var planes: [UUID: Plane] = [:]
    private var ceilingY: Float?
    private var trail: [simd_float2] = []
    private var eye = simd_float3(repeating: 0)
    private var heading: Float = 0 // radians, seen from above: atan2(z, x) of the way the phone faces
    private var lastTime: TimeInterval = 0
    private var lastLive: TimeInterval = 0
    private var lastTransform: simd_float4x4?
    private var turning: Float = 0 // radians a second, smoothed
    private var walking: Float = 0 // metres a second, smoothed
    private var tooClose = false
    private var plain = false // facing a wall ARKit can't make out
    private var plainCheck: (time: TimeInterval, heard: Int) = (0, 0)
    private var frames = 0
    private var keyAt: (heading: Float, position: simd_float3)?
    private var keyframes: [Keyframe] = []
    private var sharpSoFar: Float = 0
    private var folder: URL?
    private let disk = DispatchQueue(label: "arcasa.autoscan.keyframes", qos: .utility)
    private var latest: ARAutoScanView?
    private var warnedOpen = false // Done was tapped once with a side still missing
    private var closing = false
    private var pointingMissing = false
    private var pointingGap = false

    private let ringView = UIView(frame: CGRect(x: 0, y: 0, width: 92, height: 92))
    private let spin = CALayer()
    private var slices: [CAShapeLayer] = []
    private let percent = UILabel()
    private let arrow = UIImageView(image: UIImage(systemName: "arrow.up", withConfiguration: UIImage.SymbolConfiguration(pointSize: 26, weight: .bold)))
    private let planView = UIView()
    private let roomLayer = CAShapeLayer()
    private let wallLayer = CAShapeLayer()
    private let gapLayer = CAShapeLayer()
    private let meLayer = CAShapeLayer()

    init(labels: ARMeasureLabels, finish: @escaping (ARMeasureOutcome) -> Void, send: @escaping ([String: Any]) -> Void) {
        self.send = send
        super.init(mode: .autoscan, labels: labels, finish: finish)
    }

    required init?(coder: NSCoder) {
        fatalError("ARAutoScanViewController is made in code")
    }

    // MARK: the screen

    override fileprivate func layOutControls() {
        super.layOutControls()
        // Nothing to add or take back: the ring takes the buttons' place, and there's no length to read out. The row is
        // taken out rather than hidden, so its 56 pt buttons don't fight the stack view's hiding.
        addButton.superview?.removeFromSuperview()
        readoutBox.isHidden = true

        let centre = CGPoint(x: 46, y: 46)
        spin.frame = ringView.bounds
        ringView.layer.addSublayer(spin)
        let piece = 2 * CGFloat.pi / CGFloat(Self.sliceCount)
        for i in 0..<Self.sliceCount {
            let from = -CGFloat.pi / 2 + CGFloat(i) * piece + 0.03
            let slice = CAShapeLayer()
            slice.path = UIBezierPath(arcCenter: centre, radius: 40, startAngle: from, endAngle: from + piece - 0.06, clockwise: true).cgPath
            slice.fillColor = nil
            slice.strokeColor = UIColor(white: 1, alpha: 0.28).cgColor
            slice.lineWidth = 9
            spin.addSublayer(slice)
            slices.append(slice)
        }
        let facing = CAShapeLayer() // the way the phone faces: always the top of the ring
        let tip = UIBezierPath()
        tip.move(to: CGPoint(x: 46, y: 13))
        tip.addLine(to: CGPoint(x: 41, y: 20))
        tip.addLine(to: CGPoint(x: 51, y: 20))
        tip.close()
        facing.path = tip.cgPath
        facing.fillColor = UIColor.white.cgColor
        ringView.layer.addSublayer(facing)
        percent.font = UIFontMetrics.default.scaledFont(for: .monospacedDigitSystemFont(ofSize: 17, weight: .semibold))
        percent.adjustsFontForContentSizeCategory = true
        percent.textColor = .white
        percent.textAlignment = .center
        percent.frame = ringView.bounds
        percent.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        ringView.addSubview(percent)
        arrow.tintColor = Self.gold
        arrow.contentMode = .center
        arrow.frame = ringView.bounds
        arrow.isHidden = true
        ringView.addSubview(arrow)
        ringView.isUserInteractionEnabled = false
        ringView.isAccessibilityElement = true
        ringView.translatesAutoresizingMaskIntoConstraints = false
        bottom.insertArrangedSubview(ringView, at: 0)

        // The small plan of the room so far, under Done.
        planView.backgroundColor = Self.shade
        planView.layer.cornerRadius = 12
        planView.clipsToBounds = true
        planView.isUserInteractionEnabled = false
        planView.translatesAutoresizingMaskIntoConstraints = false
        roomLayer.fillColor = Self.gold.withAlphaComponent(0.16).cgColor
        roomLayer.strokeColor = nil
        wallLayer.strokeColor = Self.gold.cgColor
        wallLayer.fillColor = nil
        wallLayer.lineWidth = 2
        wallLayer.lineCap = .round
        gapLayer.strokeColor = UIColor(white: 1, alpha: 0.75).cgColor
        gapLayer.fillColor = nil
        gapLayer.lineWidth = 1.5
        gapLayer.lineDashPattern = [4, 4]
        meLayer.path = UIBezierPath(ovalIn: CGRect(x: -4, y: -4, width: 8, height: 8)).cgPath
        meLayer.fillColor = UIColor.white.cgColor
        for layer in [roomLayer, wallLayer, gapLayer, meLayer] { planView.layer.addSublayer(layer) }
        view.addSubview(planView)
        // Just under required: while the ring is hidden the stack view squashes it to nothing.
        let ringWide = ringView.widthAnchor.constraint(equalToConstant: 92)
        let ringHigh = ringView.heightAnchor.constraint(equalToConstant: 92)
        ringWide.priority = UILayoutPriority(999)
        ringHigh.priority = UILayoutPriority(999)
        NSLayoutConstraint.activate([
            ringWide,
            ringHigh,
            planView.topAnchor.constraint(equalTo: doneButton.bottomAnchor, constant: 10),
            planView.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -14),
            planView.widthAnchor.constraint(equalToConstant: 120),
            planView.heightAnchor.constraint(equalToConstant: 120)
        ])
    }

    /// Starts from nothing, as after an interruption: what was seen belongs to the old map of the room.
    override fileprivate func startTracking() {
        dwell = [Double](repeating: 0, count: Self.sliceCount)
        heard.removeAll()
        planes.removeAll()
        ceilingY = nil
        trail.removeAll()
        lastTime = 0
        lastLive = 0
        lastTransform = nil
        turning = 0
        walking = 0
        tooClose = false
        plain = false
        plainCheck = (0, 0)
        keyAt = nil
        keyframes.removeAll()
        sharpSoFar = 0
        latest = nil
        warnedOpen = false
        closing = false
        pointingMissing = false
        pointingGap = false
        makeFolder()
        super.startTracking()
    }

    /// The walls so far, from public/js/autoscan.js.
    func receive(_ seen: ARAutoScanView) {
        guard !finished else { return }
        latest = seen
        drawPlan()
    }

    // MARK: following the phone

    override func session(_ session: ARSession, didUpdate frame: ARFrame) {
        guard !finished else { return }
        let warning = trackingWarning(frame)
        let t = frame.camera.transform
        let now = frame.timestamp
        let dt = lastTime > 0 ? min(max(now - lastTime, 0), 0.1) : 0
        lastTime = now
        let position = Self.position(t)
        let facing = -simd_float3(t.columns.2.x, t.columns.2.y, t.columns.2.z)
        if let before = lastTransform, dt > 0 {
            let was = -simd_float3(before.columns.2.x, before.columns.2.y, before.columns.2.z)
            let angle = acos(min(1, max(-1, simd_dot(facing, was))))
            turning = turning * 0.8 + angle / Float(dt) * 0.2
            walking = walking * 0.8 + simd_distance(position, Self.position(before)) / Float(dt) * 0.2
        }
        lastTransform = t
        eye = position
        heading = atan2(facing.z, facing.x)
        frames += 1

        if warning == nil {
            gather(frame)
            if floorY != nil {
                let level = facing.y > -0.6 && facing.y < 0.85 // at the walls, not the floor or the ceiling
                if level && turning < Self.tooFast { dwell[Self.slice(heading)] += dt }
                let here = simd_float2(position.x, position.z)
                if let last = trail.last {
                    if simd_distance(last, here) >= Self.trailStep { trail.append(here) }
                } else {
                    trail.append(here)
                }
                if frames % 10 == 0 { lookAhead(now) }
                keyframeIfDue(frame)
                if now - lastLive >= Self.liveEvery {
                    lastLive = now
                    var data = snapshot(full: false)
                    data["kind"] = "live"
                    send(data)
                }
            }
        }
        if frames % 3 == 0 { drawRing() }
        if frames % 15 == 0 { drawPlan() }
        // The whole ring seen and the outline closed: done, without a tap.
        if !closing, floorY != nil, coverage >= Self.fullAt, let seen = latest, seen.closed, CACurrentMediaTime() - seen.time < 4 {
            closing = true
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) { [weak self] in self?.sendAll() }
        }
        refresh(warning: warning)
    }

    private var coverage: Double {
        return Double(dwell.filter { $0 >= Self.dwellTime }.count) / Double(Self.sliceCount)
    }

    private static func slice(_ angle: Float) -> Int {
        let turn = angle < 0 ? angle + 2 * .pi : angle
        return min(sliceCount - 1, max(0, Int(turn / (2 * .pi) * Float(sliceCount))))
    }

    /// What ARKit has seen: its feature points, and every few frames the floor, the ceiling and the upright planes.
    private func gather(_ frame: ARFrame) {
        if frames % 2 == 0, let cloud = frame.rawFeaturePoints {
            let ids = cloud.identifiers
            let at = cloud.points
            for i in 0..<min(ids.count, at.count) {
                if heard.count >= Self.mostPoints && heard[ids[i]] == nil { continue }
                heard[ids[i]] = at[i]
            }
        }
        guard frames % 10 == 0 else { return }
        let named = ARPlaneAnchor.isClassificationSupported
        var upright: [UUID: Plane] = [:] // ARKit merges planes as it learns the room, so they're read afresh
        for case let plane as ARPlaneAnchor in frame.anchors {
            let t = plane.transform
            if plane.alignment == .horizontal {
                let y = simd_mul(t, simd_float4(plane.center, 1)).y
                if y < eye.y - 0.8 {
                    if floorY.map({ y < $0 - 0.02 }) ?? true { floorY = y } // the lowest flat surface well under the phone
                } else if y > eye.y + 0.3 {
                    var ceiling = false
                    if named, case .ceiling = plane.classification { ceiling = true }
                    if !ceiling, let floor = floorY, y > floor + 2 { ceiling = true }
                    if ceiling, ceilingY.map({ y > $0 }) ?? true { ceilingY = y }
                }
                continue
            }
            let out = simd_float3(t.columns.1.x, 0, t.columns.1.z) // a plane's own y axis faces out of it
            guard simd_length(out) > 0.5 else { continue }
            let normal = simd_normalize(out)
            let along = simd_float2(-normal.z, normal.x)
            let origin = simd_float2(t.columns.3.x, t.columns.3.z)
            var lo = Float.greatestFiniteMagnitude, hi = -Float.greatestFiniteMagnitude
            var low = Float.greatestFiniteMagnitude, high = -Float.greatestFiniteMagnitude
            for v in plane.geometry.boundaryVertices {
                let w = simd_mul(t, simd_float4(v, 1))
                let s = simd_dot(simd_float2(w.x, w.z) - origin, along)
                lo = min(lo, s)
                hi = max(hi, s)
                low = min(low, w.y)
                high = max(high, w.y)
            }
            guard hi - lo > 0.1, Self.usable(simd_float3(lo, hi, low)), high.isFinite else { continue }
            var kind = "none"
            if named {
                switch plane.classification {
                case .wall: kind = "wall"
                case .door: kind = "door"
                case .window: kind = "window"
                case .none: kind = "none"
                default: kind = "other"
                }
            }
            upright[plane.identifier] = Plane(kind: kind, a: origin + along * lo, b: origin + along * hi, low: low, high: high)
        }
        planes = upright
    }

    /// Whether the phone is too near the wall it faces, and whether that wall is too plain for ARKit to make out.
    private func lookAhead(_ now: TimeInterval) {
        let centre = CGPoint(x: arView.bounds.midX, y: arView.bounds.midY)
        var ahead: Float?
        for target in [ARRaycastQuery.Target.existingPlaneGeometry, .estimatedPlane] {
            guard let query = arView.raycastQuery(from: centre, allowing: target, alignment: .vertical),
                  let hit = arView.session.raycast(query).first else { continue }
            ahead = simd_distance(eye, Self.position(hit.worldTransform))
            break
        }
        tooClose = ahead.map { $0 < Self.tooNear } ?? false
        // Plain: three seconds at the walls with hardly a new point, and no wall found ahead.
        if now - plainCheck.time >= 3 {
            plain = plainCheck.time > 0 && heard.count < Self.mostPoints && heard.count - plainCheck.heard < 20 && ahead == nil
            plainCheck = (now, heard.count)
        }
    }

    // MARK: keyframes

    /// A new folder for this scan's pictures. Only the latest scan's are kept.
    private func makeFolder() {
        guard let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else {
            folder = nil
            return
        }
        let all = caches.appendingPathComponent("autoscan", isDirectory: true)
        let here = all.appendingPathComponent("scan-\(Int(Date().timeIntervalSince1970))", isDirectory: true)
        folder = here
        disk.async {
            try? FileManager.default.removeItem(at: all)
            try? FileManager.default.createDirectory(at: here, withIntermediateDirectories: true)
        }
    }

    /// A keyframe every 15° turned or half a metre walked, while the phone is steady.
    private func keyframeIfDue(_ frame: ARFrame) {
        guard folder != nil, keyframes.count < Self.mostKeyframes, turning < 1, walking < Self.walkingFast else { return }
        if let k = keyAt {
            var turned = abs(heading - k.heading)
            if turned > .pi { turned = 2 * .pi - turned }
            guard turned >= Self.keyTurn || simd_distance(eye, k.position) >= Self.keyMove else { return }
        }
        if saveKeyframe(frame) { keyAt = (heading, eye) }
    }

    /// The camera's picture, 512 px across, with where the camera was and how it sees. False when it's blurred.
    private func saveKeyframe(_ frame: ARFrame) -> Bool {
        guard let folder = folder else { return false }
        let sharp = Self.sharpness(frame.capturedImage)
        // Blurred: well under the pictures so far. A fixed number wouldn't suit every room's light.
        if keyframes.count >= 3, sharp < sharpSoFar * 0.4 { return false }
        sharpSoFar = keyframes.isEmpty ? sharp : sharpSoFar * 0.8 + sharp * 0.2
        let image = CIImage(cvPixelBuffer: frame.capturedImage)
        let scale = Self.pictureSize / max(image.extent.width, image.extent.height)
        let small = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        guard let picture = Self.pictures.createCGImage(small, from: small.extent) else { return false }
        let file = String(format: "kf-%03ld.jpg", keyframes.count)
        var k = frame.camera.intrinsics
        let s = Float(scale)
        k.columns.0.x *= s
        k.columns.1.y *= s
        k.columns.2.x *= s
        k.columns.2.y *= s
        keyframes.append(Keyframe(file: file, time: frame.timestamp, pose: frame.camera.transform, intrinsics: k,
                                  width: picture.width, height: picture.height, sharpness: sharp))
        let url = folder.appendingPathComponent(file)
        disk.async {
            if let data = UIImage(cgImage: picture).jpegData(compressionQuality: 0.7) { try? data.write(to: url, options: .atomic) }
        }
        return true
    }

    /// How sharp a picture is: how much its brightness changes from one pixel to the next, on a grid of samples.
    private static func sharpness(_ buffer: CVPixelBuffer) -> Float {
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard CVPixelBufferGetPlaneCount(buffer) > 0, let base = CVPixelBufferGetBaseAddressOfPlane(buffer, 0) else { return 0 }
        let width = CVPixelBufferGetWidthOfPlane(buffer, 0)
        let height = CVPixelBufferGetHeightOfPlane(buffer, 0)
        let row = CVPixelBufferGetBytesPerRowOfPlane(buffer, 0)
        let luma = base.assumingMemoryBound(to: UInt8.self)
        let step = max(2, min(width, height) / 90)
        var sum: Float = 0
        var squares: Float = 0
        var count: Float = 0
        var y = step
        while y < height - step {
            var x = step
            while x < width - step {
                let i = y * row + x
                let edge = Float(luma[i - 1]) + Float(luma[i + 1]) + Float(luma[i - row]) + Float(luma[i + row]) - 4 * Float(luma[i])
                sum += edge
                squares += edge * edge
                count += 1
                x += step
            }
            y += step
        }
        guard count > 0 else { return 0 }
        let mean = sum / count
        return squares / count - mean * mean
    }

    /// The keyframes' cameras, next to the pictures, for the later steps that read them.
    private func writeFrames() {
        guard let folder = folder else { return }
        let list = keyframes.map { k -> [String: Any] in
            let p = k.pose
            let pose = [p.columns.0, p.columns.1, p.columns.2, p.columns.3].flatMap { [Double($0.x), Double($0.y), Double($0.z), Double($0.w)] }
            return ["file": k.file, "time": k.time, "pose": pose, "width": k.width, "height": k.height, "sharpness": Double(k.sharpness),
                    "fx": Double(k.intrinsics.columns.0.x), "fy": Double(k.intrinsics.columns.1.y),
                    "cx": Double(k.intrinsics.columns.2.x), "cy": Double(k.intrinsics.columns.2.y)]
        }
        // Metres; the pictures are the camera's own way up (landscape, home button on the right).
        var info: [String: Any] = ["frames": list, "units": "metres", "orientation": "landscapeRight"]
        if let floor = floorY { info["floorY"] = Double(floor) }
        let url = folder.appendingPathComponent("frames.json")
        disk.async {
            guard JSONSerialization.isValidJSONObject(info), let data = try? JSONSerialization.data(withJSONObject: info) else { return }
            try? data.write(to: url, options: .atomic)
        }
    }

    // MARK: what's sent

    /// What's been seen, in cm with y up: the floor, the ceiling, the upright planes, the feature points high enough to
    /// be above most furniture (one per small cube, so there aren't too many), and where the phone went.
    private func snapshot(full: Bool) -> [String: Any] {
        var out: [String: Any] = [:]
        guard let floor = floorY else { return out }
        out["floorY"] = Self.cm(floor)
        if let c = ceilingY { out["ceilingY"] = Self.cm(c) }
        out["planes"] = planes.values.map { p -> [String: Any] in
            ["kind": p.kind, "a": [Self.cm(p.a.x), Self.cm(p.a.y)], "b": [Self.cm(p.b.x), Self.cm(p.b.y)], "y0": Self.cm(p.low), "y1": Self.cm(p.high)]
        }
        let lowest = floor + 1.2
        let cube: Float = full ? 0.02 : 0.04
        let most = full ? 40000 : 8000
        var taken = Set<SIMD3<Int32>>()
        var flat: [Double] = []
        flat.reserveCapacity(min(heard.count, most) * 3)
        for p in heard.values where p.y >= lowest && Self.usable(p) && abs(p.x) < 500 && abs(p.y) < 500 && abs(p.z) < 500 {
            if taken.count >= most { break }
            let key = SIMD3<Int32>(Int32((p.x / cube).rounded(.down)), Int32((p.y / cube).rounded(.down)), Int32((p.z / cube).rounded(.down)))
            guard taken.insert(key).inserted else { continue }
            flat.append(Self.tenth(p.x))
            flat.append(Self.tenth(p.y))
            flat.append(Self.tenth(p.z))
        }
        out["points"] = flat
        var path: [Double] = []
        for spot in trail {
            path.append(Self.tenth(spot.x))
            path.append(Self.tenth(spot.y))
        }
        out["trail"] = path
        return out
    }

    /// Centimetres to a tenth. Always finite, because NaN can't cross to JavaScript.
    private static func tenth(_ metres: Float) -> Double {
        let v = (Double(metres) * 1000).rounded() / 10
        return v.isFinite ? v : 0
    }

    private func sendAll() {
        guard !finished else { return }
        var result = snapshot(full: true)
        result["mode"] = mode.rawValue
        result["covered"] = coverage
        result["keyframes"] = ["count": keyframes.count, "folder": folder?.lastPathComponent ?? ""] as [String: Any]
        result["source"] = "arkit"
        result["lidar"] = ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh)
        writeFrames()
        close(.done(result))
    }

    override fileprivate func doneTapped() {
        guard !finished, !closing, floorY != nil else { return }
        // A side still missing: say so once, and finish on the second tap.
        if let seen = latest, !seen.closed, !seen.gaps.isEmpty, !warnedOpen {
            warnedOpen = true
            UINotificationFeedbackGenerator().notificationOccurred(.warning)
            return
        }
        sendAll()
    }

    /// Cancelled, or gone wrong: the pictures go too.
    override fileprivate func close(_ outcome: ARMeasureOutcome) {
        switch outcome {
        case .done:
            break
        default:
            if let here = folder { disk.async { try? FileManager.default.removeItem(at: here) } }
        }
        super.close(outcome)
    }

    // MARK: drawing

    private func drawRing() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        spin.setAffineTransform(CGAffineTransform(rotationAngle: CGFloat(-heading)))
        for (i, slice) in slices.enumerated() {
            slice.strokeColor = dwell[i] >= Self.dwellTime ? Self.gold.cgColor : UIColor(white: 1, alpha: 0.28).cgColor
        }
        CATransaction.commit()
        let text = "\(Int((coverage * 100).rounded()))%"
        if percent.text != text { percent.text = text }
        ringView.accessibilityLabel = text

        // Where to go next: a side of the room not seen yet, else the nearest gap in the ring.
        var toward: Float?
        pointingMissing = false
        pointingGap = false
        if let seen = latest, !seen.gaps.isEmpty, coverage >= 0.5 || warnedOpen {
            let me = simd_float2(eye.x, eye.z) * 100
            var best: simd_float2?
            for gap in seen.gaps {
                let middle = (gap.0 + gap.1) / 2
                if best.map({ simd_distance(middle, me) < simd_distance($0, me) }) ?? true { best = middle }
            }
            if let m = best {
                toward = atan2(m.y - me.y, m.x - me.x)
                pointingMissing = true
            }
        } else if coverage >= 0.5, coverage < 1, dwell[Self.slice(heading)] >= Self.dwellTime {
            var bestOff = Float.greatestFiniteMagnitude
            for i in 0..<Self.sliceCount where dwell[i] < Self.dwellTime {
                let middle = (Float(i) + 0.5) / Float(Self.sliceCount) * 2 * .pi
                var off = middle - heading
                while off > .pi { off -= 2 * .pi }
                while off < -.pi { off += 2 * .pi }
                if abs(off) < abs(bestOff) {
                    bestOff = off
                    toward = middle
                }
            }
            pointingGap = toward != nil
        }
        arrow.isHidden = toward == nil
        percent.isHidden = toward != nil
        if let angle = toward { arrow.transform = CGAffineTransform(rotationAngle: CGFloat(angle - heading)) }
    }

    /// The small plan: the walls found (ocean blue), the sides still missing (dashed), the room so far, and the phone.
    private func drawPlan() {
        let box = planView.bounds.insetBy(dx: 10, dy: 10)
        guard box.width > 0, box.height > 0 else { return }
        let walls: [(simd_float2, simd_float2)]
        var gaps: [(simd_float2, simd_float2)] = []
        var outline: [simd_float2] = []
        if let seen = latest {
            walls = seen.walls
            gaps = seen.gaps
            outline = seen.outline
        } else {
            walls = planes.values.filter { $0.kind != "other" }.map { ($0.a * 100, $0.b * 100) } // until the first answer
        }
        let me = simd_float2(eye.x, eye.z) * 100
        var lo = me
        var hi = me
        var every: [simd_float2] = outline
        for w in walls + gaps {
            every.append(w.0)
            every.append(w.1)
        }
        for p in every {
            lo = simd_min(lo, p)
            hi = simd_max(hi, p)
        }
        let span = simd_max(hi - lo, simd_float2(repeating: 300)) // at least 3 m across, so the start isn't a blur
        let scale = min(Float(box.width) / span.x, Float(box.height) / span.y)
        let middle = (lo + hi) / 2
        func at(_ p: simd_float2) -> CGPoint {
            return CGPoint(x: box.midX + CGFloat((p.x - middle.x) * scale), y: box.midY + CGFloat((p.y - middle.y) * scale))
        }
        let wallPath = UIBezierPath()
        for (a, b) in walls {
            wallPath.move(to: at(a))
            wallPath.addLine(to: at(b))
        }
        let gapPath = UIBezierPath()
        for (a, b) in gaps {
            gapPath.move(to: at(a))
            gapPath.addLine(to: at(b))
        }
        let roomPath = UIBezierPath()
        if let first = outline.first {
            roomPath.move(to: at(first))
            for p in outline.dropFirst() { roomPath.addLine(to: at(p)) }
            roomPath.close()
        }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        wallLayer.path = wallPath.cgPath
        gapLayer.path = gapPath.cgPath
        roomLayer.path = roomPath.cgPath
        meLayer.position = at(me)
        CATransaction.commit()
    }

    override fileprivate func draw(eye: simd_float3) {}

    override fileprivate func refresh(warning: String?) {
        let coached = coaching.isActive
        let floor = floorY != nil
        show(crosshair, false)
        show(readoutBox, false)
        show(bottom, !coached)
        show(doneButton, !coached)
        show(planView, !coached && floor)
        show(ringView, floor)
        enable(doneButton, floor && !closing && (!planes.isEmpty || heard.count > 200))

        let hint: String
        if let warning = warning {
            hint = warning
        } else if !floor {
            hint = labels.more("asOpen", "Stand in the room and point at a wall.")
        } else if closing {
            hint = labels.more("asClosed", "That's the whole room.")
        } else if turning > Self.tooFast || walking > Self.walkingFast {
            hint = labels.more("asSlower", "Slower.")
        } else if tooClose {
            hint = labels.more("asBack", "Step back a little.")
        } else if warnedOpen, latest.map({ !$0.closed }) ?? false {
            hint = labels.more("asMissing", "Walk along the side that's missing.") + " " + labels.more("asAgain", "Tap Done again to finish anyway.")
        } else if plain {
            hint = labels.more("asPlain", "Point at something on the wall: a switch, a frame, the ceiling edge.")
        } else if pointingMissing {
            hint = labels.more("asMissing", "Walk along the side that's missing.")
        } else if pointingGap {
            hint = labels.more("asGap", "Turn to the gap in the ring.")
        } else {
            hint = labels.more("asWalk", "Walk slowly along the walls. Keep the top of the wall in view.")
        }
        if hintLabel.text != hint { hintLabel.text = hint }
    }
}
