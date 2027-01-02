import UIKit
import simd
import Capacitor
import RoomPlan

/// Scans a room with Apple's RoomPlan on phones that have LiDAR, and hands the measurements to the web app.
/// Swift only measures: public/js/roomplan.js turns the result into an Arcasa room, where it can be tested.
///
/// From JavaScript (registered in MainViewController):
///   Capacitor.Plugins.RoomScan.isSupported()  -> { supported: Bool }
///   Capacitor.Plugins.RoomScan.scan({ hint, done, cancel, building })
///     resolves with { walls, doors, windows, openings, objects, floors, ios }, in centimetres (see roomplan.js), with
///     each object's id, parent and attributes (what kind of sofa, table, chair or storage) on iOS 17;
///     rejects with "cancelled" when the user cancels, or with a plain sentence when something goes wrong.
@objc(RoomScanPlugin)
public class RoomScanPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RoomScanPlugin"
    public let jsName = "RoomScan"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise)
    ]

    @objc func isSupported(_ call: CAPPluginCall) {
        if #available(iOS 16.0, *) {
            call.resolve(["supported": RoomCaptureSession.isSupported])
        } else {
            call.resolve(["supported": false])
        }
    }

    @objc func scan(_ call: CAPPluginCall) {
        guard #available(iOS 16.0, *) else {
            call.reject("Scanning a room needs iOS 16 or later.")
            return
        }
        guard RoomCaptureSession.isSupported else {
            call.reject("This device has no LiDAR scanner, so it can't scan rooms.")
            return
        }
        let labels = RoomScanLabels(
            hint: call.getString("hint") ?? "Walk slowly round the room. Point at each wall, door and window.",
            done: call.getString("done") ?? "Done",
            cancel: call.getString("cancel") ?? "Cancel",
            building: call.getString("building") ?? "Building your room…"
        )
        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.bridge?.viewController else {
                call.reject("The scanner couldn't open.")
                return
            }
            let scanner = RoomScanViewController(labels: labels) { outcome in
                switch outcome {
                case .done(let room): call.resolve(room)
                case .cancelled: call.reject("cancelled", "cancelled")
                case .failed(let message): call.reject(message)
                }
            }
            presenter.present(scanner, animated: true)
        }
    }
}

struct RoomScanLabels {
    let hint: String
    let done: String
    let cancel: String
    let building: String
}

enum RoomScanOutcome {
    case done([String: Any])
    case cancelled
    case failed(String)
}

/// Full screen: Apple's RoomCaptureView with Cancel, Done and a short hint.
/// Done stops the session; RoomPlan then processes the scan and the result goes back to JavaScript.
@available(iOS 16.0, *)
final class RoomScanViewController: UIViewController, RoomCaptureViewDelegate {
    private enum Phase { case ready, scanning, processing, finished }

    private let labels: RoomScanLabels
    private let finish: (RoomScanOutcome) -> Void
    private var phase = Phase.ready
    private var captureView: RoomCaptureView!
    private let hintLabel = UILabel()
    private let spinner = UIActivityIndicatorView(style: .medium)
    private var doneButton: UIButton!
    private var wasIdleTimerDisabled = false

    init(labels: RoomScanLabels, finish: @escaping (RoomScanOutcome) -> Void) {
        self.labels = labels
        self.finish = finish
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
        isModalInPresentation = true
    }

    required init?(coder: NSCoder) {
        fatalError("RoomScanViewController is made in code")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        captureView = RoomCaptureView(frame: view.bounds)
        captureView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        captureView.delegate = self
        view.addSubview(captureView)
        layOutControls()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard phase == .ready else { return }
        phase = .scanning
        wasIdleTimerDisabled = UIApplication.shared.isIdleTimerDisabled
        UIApplication.shared.isIdleTimerDisabled = true // the screen stays on while walking round
        captureView.captureSession.run(configuration: RoomCaptureSession.Configuration())
    }

    // MARK: controls

    private func layOutControls() {
        let cancel = pill(labels.cancel, background: UIColor(white: 0.07, alpha: 0.8), text: .white) { [weak self] in self?.cancelTapped() }
        let done = pill(labels.done, background: UIColor(red: 0.239, green: 0.608, blue: 1.0, alpha: 1), text: UIColor(white: 0.07, alpha: 1)) { [weak self] in self?.doneTapped() }
        doneButton = done

        hintLabel.text = labels.hint
        hintLabel.textColor = .white
        hintLabel.font = .preferredFont(forTextStyle: .subheadline)
        hintLabel.adjustsFontForContentSizeCategory = true
        hintLabel.numberOfLines = 0
        hintLabel.textAlignment = .center
        spinner.color = .white
        spinner.hidesWhenStopped = true
        let hint = UIStackView(arrangedSubviews: [spinner, hintLabel])
        hint.axis = .horizontal
        hint.spacing = 10
        hint.alignment = .center
        hint.isLayoutMarginsRelativeArrangement = true
        hint.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 12, leading: 16, bottom: 12, trailing: 16)
        hint.backgroundColor = UIColor(white: 0.07, alpha: 0.8)
        hint.layer.cornerRadius = 14
        hint.isUserInteractionEnabled = false

        for v in [cancel, done, hint] {
            v.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(v)
        }
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            cancel.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 14),
            cancel.topAnchor.constraint(equalTo: safe.topAnchor, constant: 10),
            done.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -14),
            done.topAnchor.constraint(equalTo: safe.topAnchor, constant: 10),
            hint.leadingAnchor.constraint(greaterThanOrEqualTo: safe.leadingAnchor, constant: 14),
            hint.trailingAnchor.constraint(lessThanOrEqualTo: safe.trailingAnchor, constant: -14),
            hint.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            hint.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -16)
        ])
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

    private func doneTapped() {
        guard phase == .scanning else { return }
        showProcessing()
        captureView.captureSession.stop()
    }

    private func cancelTapped() {
        guard phase == .scanning || phase == .processing else { return }
        let wasScanning = phase == .scanning
        close(.cancelled)
        if wasScanning { captureView.captureSession.stop() }
    }

    private func showProcessing() {
        phase = .processing
        doneButton.isEnabled = false
        hintLabel.text = labels.building
        spinner.startAnimating()
    }

    // MARK: RoomCaptureViewDelegate

    func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: Error?) -> Bool {
        guard phase == .scanning || phase == .processing else { return false }
        if let error = error {
            close(.failed(error.localizedDescription))
            return false
        }
        if phase == .scanning { showProcessing() } // the session ended by itself: use what it has
        return true
    }

    func captureView(didPresent processedResult: CapturedRoom, error: Error?) {
        guard phase == .processing else { return }
        if let error = error {
            close(.failed(error.localizedDescription))
            return
        }
        close(.done(RoomScanExport.json(processedResult)))
    }

    private func close(_ outcome: RoomScanOutcome) {
        guard phase != .finished else { return }
        phase = .finished
        spinner.stopAnimating()
        UIApplication.shared.isIdleTimerDisabled = wasIdleTimerDisabled
        let finish = self.finish
        dismiss(animated: true) { finish(outcome) }
    }
}

/// A CapturedRoom as plain JSON: centimetres on the floor (x and z), and each thing's direction as the angle of its
/// own x axis (along a wall, across a piece's width). Every number is finite, because NaN can't cross to JavaScript.
@available(iOS 16.0, *)
@MainActor
enum RoomScanExport {
    static func json(_ room: CapturedRoom) -> [String: Any] {
        var out: [String: Any] = [
            "walls": room.walls.map(surface),
            "doors": room.doors.map(surface),
            "windows": room.windows.map(surface),
            "openings": room.openings.map(surface),
            "objects": room.objects.map(object),
            "floors": [[[Double]]](),
            "ios": UIDevice.current.systemVersion
        ]
        if #available(iOS 17.0, *) {
            out["floors"] = room.floors.map { floor in
                floor.polygonCorners.map { p -> [Double] in
                    let w = floor.transform * SIMD4<Float>(p.x, p.y, p.z, 1)
                    return [cm(w.x), cm(w.z)]
                }
            }
        }
        return out
    }

    private static func surface(_ s: CapturedRoom.Surface) -> [String: Any] {
        var o = pose(s.transform)
        o["w"] = cm(s.dimensions.x)
        o["h"] = cm(s.dimensions.y)
        o["confidence"] = confidence(s.confidence)
        if case .door(isOpen: let open) = s.category { o["isOpen"] = open }
        return o
    }

    private static func object(_ b: CapturedRoom.Object) -> [String: Any] {
        var o = pose(b.transform)
        o["w"] = cm(b.dimensions.x)
        o["h"] = cm(b.dimensions.y)
        o["d"] = cm(b.dimensions.z)
        o["category"] = category(b.category)
        o["confidence"] = confidence(b.confidence)
        if #available(iOS 17.0, *) { kinds(b, into: &o) }
        return o
    }

    /// What kind of piece it is, where RoomPlan can tell (iOS 17), in plain words roomplan.js reads; and the ids that
    /// tie an L-sofa's short side (lShapedExtension) to its sofa.
    @available(iOS 17.0, *)
    private static func kinds(_ b: CapturedRoom.Object, into o: inout [String: Any]) {
        o["id"] = b.identifier.uuidString
        if let p = b.parentIdentifier { o["parent"] = p.uuidString }
        var a: [String: String] = [:]
        if let v = b.attribute(of: SofaType.self) {
            switch v {
            case .rectangular: a["sofa"] = "rectangular"
            case .singleSeat: a["sofa"] = "singleSeat"
            case .lShaped: a["sofa"] = "lShaped"
            case .lShapedExtension: a["sofa"] = "lShapedExtension"
            default: break
            }
        }
        if let v = b.attribute(of: TableShapeType.self) {
            switch v {
            case .rectangular: a["tableShape"] = "rectangular"
            case .circularElliptic: a["tableShape"] = "circularElliptic"
            case .lShaped: a["tableShape"] = "lShaped"
            default: break
            }
        }
        if let v = b.attribute(of: TableType.self) {
            switch v {
            case .dining: a["table"] = "dining"
            case .coffee: a["table"] = "coffee"
            default: break
            }
        }
        if let v = b.attribute(of: ChairType.self) {
            switch v {
            case .dining: a["chair"] = "dining"
            case .stool: a["chair"] = "stool"
            case .swivel: a["chair"] = "swivel"
            default: break
            }
        }
        if let v = b.attribute(of: ChairArmType.self) { a["chairArm"] = v == .existing ? "existing" : "missing" }
        if let v = b.attribute(of: ChairBackType.self) { a["chairBack"] = v == .existing ? "existing" : "missing" }
        if let v = b.attribute(of: StorageType.self) {
            switch v {
            case .cabinet: a["storage"] = "cabinet"
            case .shelf: a["storage"] = "shelf"
            default: break
            }
        }
        if !a.isEmpty { o["attributes"] = a }
    }

    private static func pose(_ t: simd_float4x4) -> [String: Any] {
        let across = t.columns.0, centre = t.columns.3
        let yaw = atan2(Double(across.z), Double(across.x))
        return ["cx": cm(centre.x), "cz": cm(centre.z), "yaw": yaw.isFinite ? (yaw * 10000).rounded() / 10000 : 0]
    }

    private static func cm(_ metres: Float) -> Double {
        let v = Double(metres) * 100
        return v.isFinite ? (v * 10).rounded() / 10 : 0
    }

    private static func confidence(_ c: CapturedRoom.Confidence) -> String {
        switch c {
        case .high: return "high"
        case .medium: return "medium"
        case .low: return "low"
        @unknown default: return "medium"
        }
    }

    private static func category(_ c: CapturedRoom.Object.Category) -> String {
        switch c {
        case .storage: return "storage"
        case .refrigerator: return "refrigerator"
        case .stove: return "stove"
        case .bed: return "bed"
        case .sink: return "sink"
        case .washerDryer: return "washerDryer"
        case .toilet: return "toilet"
        case .bathtub: return "bathtub"
        case .oven: return "oven"
        case .dishwasher: return "dishwasher"
        case .table: return "table"
        case .sofa: return "sofa"
        case .chair: return "chair"
        case .fireplace: return "fireplace"
        case .television: return "television"
        case .stairs: return "stairs"
        @unknown default: return "other"
        }
    }
}
