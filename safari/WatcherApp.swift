import SwiftUI
import SafariServices

@main
struct WatcherApp: App {
    var body: some Scene {
        Window("ETB Watcher", id: "setup") {
            SetupView()
        }
        .windowResizability(.contentSize)
    }
}

struct SetupView: View {
    @State private var errorMessage = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack(spacing: 14) {
                Image(nsImage: NSApplication.shared.applicationIconImage)
                    .resizable().frame(width: 64, height: 64)
                VStack(alignment: .leading, spacing: 4) {
                    Text("ETB Route Watcher").font(.title.bold())
                    Text("Safari extension setup").foregroundStyle(.secondary)
                }
            }
            Divider()
            step(1, "Show developer features",
                 "In Safari → Settings → Advanced, enable Show features for web developers (or Show Develop menu in menu bar).")
            step(2, "Allow unsigned extensions",
                 "In Safari → Settings → Developer or the Develop menu, select Allow Unsigned Extensions. This affects all extensions. Repeat after quitting Safari.")
            step(3, "Enable ETB Route Watcher",
                 "In Safari → Settings → Extensions, turn on ETB Route Watcher. Grant website access only on ETB. Sign in there and review Route settings before starting.")
            Text("Keep this app in Applications. You can close this window after setup.")
                .foregroundStyle(.secondary)
            if !errorMessage.isEmpty {
                Text(errorMessage).foregroundStyle(.red)
            }
            HStack {
                Spacer()
                Button("Open Safari Extension Settings") {
                    let identifier = Bundle.main.bundleIdentifier! + ".Extension"
                    SFSafariApplication.showPreferencesForExtension(withIdentifier: identifier) { error in
                        DispatchQueue.main.async {
                            errorMessage = error == nil ? "" :
                                "Open Safari → Settings → Extensions manually. Check step 2 if the extension is missing."
                        }
                    }
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
            }
        }
        .padding(28)
        .frame(width: 520)
        .fixedSize(horizontal: false, vertical: true)
    }

    private func step(_ number: Int, _ title: String, _ detail: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Text(String(number)).font(.headline).foregroundStyle(.white)
                .frame(width: 26, height: 26).background(Color.accentColor, in: Circle())
            VStack(alignment: .leading, spacing: 5) {
                Text(title).font(.headline)
                Text(detail).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
