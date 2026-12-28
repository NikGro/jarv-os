import XCTest

/// Bedient die App im Simulator wie eine Person: koppeln, anmelden, schreiben, weggehen und über
/// eine Mitteilung zurückkommen. ios/use.sh stellt das Gerät dafür bereit.
final class AppTest: XCTestCase {
    private let app = XCUIApplication()
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let environment = ProcessInfo.processInfo.environment

    /// Der Simulator der CI braucht allein für den ersten Webprozess bis zu drei Minuten.
    private static let patience: TimeInterval = 480

    override func setUp() { continueAfterFailure = false }

    override func tearDown() {
        shoot("ende")
        if testRun?.hasSucceeded == false { print(app.debugDescription, springboard.debugDescription) }
    }

    func testApp() throws {
        keepKeyboard()
        app.launchArguments = ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        app.launch()
        let link = try XCTUnwrap(environment["JARVOS_LINK"])

        // Der Projekt-Server fehlt: Die App sagt es und bietet einen Ausweg an.
        pair(link.replacingOccurrences(of: "&l=", with: "&r=").replacingOccurrences(of: "8940", with: "9"))
        XCTAssert(app.staticTexts["Projekt-Server nicht erreichbar"].waitForExistence(timeout: Self.patience))
        shoot("verbindung")
        app.buttons["Neu koppeln"].tap()

        pair(link)
        let user = app.webViews.textFields["Benutzername"]
        XCTAssert(user.waitForExistence(timeout: Self.patience))
        focus(user)
        user.typeText("anna")
        // WebKit meldet den Feldwert asynchron an die Bedienungshilfen.
        // Nur den Wert abwarten, damit eine verlorene Eingabe den Test weiter fehlschlagen lässt.
        let entered = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", "anna"), object: user)
        wait(for: [entered], timeout: 30)
        let password = app.webViews.secureTextFields["Passwort"]
        password.tap()
        password.typeText("richtig-geheim\n")

        // iOS fragt einmal, ob die App sich melden darf; „Erlauben“ steht rechts.
        let question = springboard.alerts.firstMatch
        XCTAssert(question.waitForExistence(timeout: Self.patience))
        shoot("erlaubnis")
        question.buttons.element(boundBy: 1).tap()

        let field = app.webViews.textViews.firstMatch
        XCTAssert(field.waitForExistence(timeout: Self.patience))
        shoot("chat")
        focus(field)
        checkField(field)
        shoot("tastatur")

        // Weggehen und mit offener Tastatur zurückkommen.
        XCUIDevice.shared.press(.home)
        let news = springboard.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS 'Der Besuch hat abgesagt'")).firstMatch
        XCTAssert(news.waitForExistence(timeout: Self.patience))
        shoot("mitteilung")
        news.tap()
        XCTAssert(app.wait(for: .runningForeground, timeout: Self.patience))
        XCTAssert(field.waitForExistence(timeout: Self.patience))
        if app.keyboards.firstMatch.exists { checkField(field) }
        shoot("zurueck")
    }

    /// Was der Test tippt, hält iOS für eine angeschlossene Tastatur und blendet die auf dem
    /// Bildschirm manchmal von selbst aus. Eine öffentliche Einstellung dafür gibt es nicht; Appium
    /// schaltet es genauso ab.
    private func keepKeyboard() {
        let type: AnyObject? = NSClassFromString("UIKeyboardImpl")
        let keyboard = type?.perform(NSSelectorFromString("sharedInstance"))?.takeUnretainedValue() as? NSObject
        guard let keyboard, keyboard.responds(to: NSSelectorFromString("setAutomaticMinimizationEnabled:")) else {
            return XCTFail("iOS kennt die Einstellung der Tastatur nicht mehr")
        }
        keyboard.setValue(false, forKey: "automaticMinimizationEnabled")
    }

    private func pair(_ link: String) {
        let input = app.textFields["Kopierter Link"]
        XCTAssert(input.waitForExistence(timeout: Self.patience))
        input.tap()
        input.typeText(link + "\n")
    }

    /// Tippt einmal in ein Feld; die Tastatur muss kommen. Bliebe sie aus, tippte auch eine Person
    /// vergeblich, deshalb versucht es der Test nicht noch einmal.
    private func focus(_ field: XCUIElement) {
        field.tap()
        XCTAssert(app.keyboards.firstMatch.waitForExistence(timeout: 60), "Keine Tastatur nach dem Tippen")
    }

    /// Das Feld steht direkt über der Tastatur, ohne Leiste dazwischen.
    private func checkField(_ field: XCUIElement) {
        let keyboard = app.keyboards.firstMatch
        XCTAssert(keyboard.waitForExistence(timeout: Self.patience))
        Thread.sleep(forTimeInterval: 2)
        let gap = keyboard.frame.minY - field.frame.maxY
        XCTAssert((0..<80).contains(gap), "Abstand zur Tastatur: \(gap)")
    }

    private func shoot(_ name: String) {
        guard let folder = environment["JARVOS_SHOTS"] else { return }
        let file = URL(filePath: folder).appending(path: "\(name).png")
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: file)
    }
}
