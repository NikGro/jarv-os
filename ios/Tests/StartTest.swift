import XCTest

/// Berührt die gekoppelte App gleich nach dem Start und wenn ihre Oberfläche steht. ios/start.sh
/// hat das Gerät dafür schon gespeichert, wie nach einem Update.
final class StartTest: XCTestCase {
    func testTouch() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        app.launch()
        touch(app)
        // Der Simulator der CI braucht allein für den ersten Webprozess bis zu drei Minuten.
        XCTAssert(app.webViews.textFields["Benutzername"].waitForExistence(timeout: 480))
        touch(app)
    }

    private func touch(_ app: XCUIApplication) {
        let middle = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        middle.tap()
        // Vom Rand wischt man in der Webansicht zurück.
        app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5)).press(forDuration: 0.05, thenDragTo: middle)
        Thread.sleep(forTimeInterval: 2)
        XCTAssertEqual(app.state, .runningForeground, "Die App ist bei der Berührung abgestürzt")
    }
}
