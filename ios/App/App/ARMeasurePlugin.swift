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
///     resolves with { mode, points: [{ x, y, z, on }], floorY, source, lidar }, in centimetres with y up;
///     rejects with "cancelled" when the user cancels, or with a plain sentence when something goes wrong.
@objc(ARMeasurePlugin)
public class ARMeasurePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ARMeasurePlugin"
    public let jsName = "ARMeasure"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "measure", returnType: CAPPluginReturnPromise)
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
        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.bridge?.viewController, presenter.presentedViewController == nil else {
                call.reject("The camera couldn't open.")
                return
            }
            let screen = ARMeasureViewController(mode: mode, labels: labels) { outcome in
                switch outcome {
                case .done(let result): call.resolve(result)
                case .cancelled: call.reject("cancelled", "cancelled")
                case .failed(let message): call.reject(message)
                }
            }
            presenter.present(screen, animated: true)
        }
    }
}

enum ARMeasureMode: String {
    case distance
    case floor
    case height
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

    init(_ given: JSObject) {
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
final class ARMeasureViewController: UIViewController, ARSessionDelegate {
    private struct Spot {
        let position: simd_float3 // metres
        let on: String // what the crosshair hit: "plane", "estimated", "floor", "above" or "ceiling"
    }

    private static let needed = 2 // points in a gap or a height
    private static let farthest: Float = 10 // metres: past this, aiming at the floor is too shallow to trust
    private static let steepest: Float = 0.34 // the cosine of 70 degrees: looking up more steeply, a small tilt is a big error
    private static let snap: Float = 0.12 // metres: aiming this close under the ceiling means the ceiling
    private static let found = UIColor(red: 0.45, green: 0.85, blue: 0.5, alpha: 1)
    private static let gold = UIColor(red: 0.827, green: 0.663, blue: 0.424, alpha: 1)
    private static let shade = UIColor(white: 0.07, alpha: 0.8)

    private let mode: ARMeasureMode
    private let labels: ARMeasureLabels
    private let finish: (ARMeasureOutcome) -> Void

    private let arView = ARSCNView(frame: .zero)
    private let coaching = ARCoachingOverlayView()
    private let crosshair = UIImageView(image: UIImage(systemName: "plus", withConfiguration: UIImage.SymbolConfiguration(pointSize: 26, weight: .light)))
    private let hintLabel = UILabel()
    private let readoutLabel = UILabel()
    private var readoutBox: UIView!
    private var bottom: UIStackView!
    private var addButton: UIButton!
    private var undoButton: UIButton!
    private var doneButton: UIButton!

    private let aimDot = ARMeasureViewController.makeDot()
    private let line = ARMeasureViewController.makeLine()
    private var dots: [SCNNode] = []

    private var points: [Spot] = []
    private var aim: Spot? // where Add point would put the next one
    private var aimedAt: TimeInterval = 0
    private var onCeiling = false // whether the line is drawn as stopped at the ceiling
    private var floorY: Float? // metres; set by the first point, when that's on the floor
    private var started = false
    private var finished = false
    private var wasIdleTimerDisabled = false

    init(mode: ARMeasureMode, labels: ARMeasureLabels, finish: @escaping (ARMeasureOutcome) -> Void) {
        self.mode = mode
        self.labels = labels
        self.finish = finish
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
        isModalInPresentation = true
    }

    /// Whether the first point has to be on the floor.
    private var fromFloor: Bool { return mode != .distance }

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
    private func startTracking() {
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
    private func trackingWarning(_ frame: ARFrame) -> String? {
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
    private func findSpot(eye: simd_float3) -> Spot? {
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
    private func findTop(above base: simd_float3, from centre: CGPoint, eye: simd_float3) -> Spot? {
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
    private func ceilingHeight(over base: simd_float3, eye: simd_float3) -> Float? {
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

    private static func position(_ t: simd_float4x4) -> simd_float3 {
        return simd_float3(t.columns.3.x, t.columns.3.y, t.columns.3.z)
    }

    private static func usable(_ p: simd_float3) -> Bool {
        return p.x.isFinite && p.y.isFinite && p.z.isFinite
    }

    // MARK: drawing in the room

    private static func paint() -> SCNMaterial {
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = gold
        material.readsFromDepthBuffer = false
        return material
    }

    private static func makeDot() -> SCNNode {
        let ball = SCNSphere(radius: 0.006)
        ball.materials = [paint()]
        return SCNNode(geometry: ball)
    }

    private static func makeLine() -> SCNNode {
        let rod = SCNCylinder(radius: 0.002, height: 1)
        rod.materials = [paint()]
        return SCNNode(geometry: rod)
    }

    private func draw(eye: simd_float3) {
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

        guard let (a, b) = ends, simd_distance(a, b) > 0.005 else {
            line.isHidden = true
            return
        }
        // The rod stands along y and looks the same both ways up, so it's only ever turned towards the upper half.
        var direction = simd_normalize(b - a)
        if direction.y < 0 { direction = -direction }
        let middle = (a + b) / 2
        let thick = size(middle)
        line.simdPosition = middle
        line.simdOrientation = simd_quatf(from: simd_float3(0, 1, 0), to: direction)
        line.simdScale = simd_float3(thick, simd_distance(a, b), thick)
        line.isHidden = false
    }

    /// Both ends of the gap or height: the two points, or the first one and the spot being aimed at.
    private var ends: (simd_float3, simd_float3)? {
        guard let a = points.first?.position else { return nil }
        if points.count > 1 { return (a, points[1].position) }
        guard let b = aim?.position else { return nil }
        return (a, b)
    }

    // MARK: controls

    private func layOutControls() {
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

    private func style(_ label: UILabel, _ font: UIFont) {
        label.font = font
        label.adjustsFontForContentSizeCategory = true
        label.textColor = .white
        label.textAlignment = .center
        label.numberOfLines = 0
    }

    private func boxed(_ label: UILabel) -> UIView {
        let box = UIStackView(arrangedSubviews: [label])
        box.isLayoutMarginsRelativeArrangement = true
        box.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 10, leading: 16, bottom: 10, trailing: 16)
        box.backgroundColor = Self.shade
        box.layer.cornerRadius = 14
        box.isUserInteractionEnabled = false
        return box
    }

    private func pill(_ title: String, background: UIColor, text: UIColor, action: @escaping () -> Void) -> UIButton {
        var c = UIButton.Configuration.filled()
        c.title = title
        c.baseBackgroundColor = background
        c.baseForegroundColor = text
        c.cornerStyle = .medium
        c.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 18, bottom: 12, trailing: 18)
        return UIButton(configuration: c, primaryAction: UIAction { _ in action() })
    }

    /// Runs on every frame, so it only touches what changed.
    private func refresh(warning: String?) {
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
    private var aimHint: String {
        guard mode == .height, let aim = aim else { return points.isEmpty ? labels.first : labels.second }
        guard let base = points.first?.position else { return aim.on == "floor" ? labels.floorFound : labels.first }
        if aim.on == "ceiling" { return labels.ceilingFound }
        return aim.position.y - base.y > 1.9 ? labels.noCeiling : labels.second
    }

    private func show(_ v: UIView, _ on: Bool) {
        if v.isHidden == on { v.isHidden = !on }
    }

    private func enable(_ button: UIButton, _ on: Bool) {
        if button.isEnabled != on { button.isEnabled = on }
    }

    private func addTapped() {
        guard !finished, points.count < Self.needed, let spot = aim else { return }
        if fromFloor && points.isEmpty { floorY = spot.position.y }
        points.append(spot)
        aim = nil
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    private func undoTapped() {
        guard !finished, !points.isEmpty else { return }
        points.removeLast()
        if points.isEmpty { floorY = nil }
    }

    private func doneTapped() {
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
    private static func cm(_ metres: Float) -> Double {
        let v = Double(metres) * 100
        return v.isFinite ? (v * 100).rounded() / 100 : 0
    }

    private func close(_ outcome: ARMeasureOutcome) {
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
