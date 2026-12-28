//go:build windows

package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

//go:embed mti-icon.ico
var embeddedIcon []byte

const (
	appName          = "Maliha Travels (MTI)"
	appDisplayTitle  = "Maliha Travels International — MTI"
	appFolderName    = "MalihaTravelsMTI"
	appExeName       = "MalihaTravelsMTI.exe"
	appVersion       = "2.5.1"
	appPublisher     = "Maliha Travels International"
	defaultLiveURL   = "https://ais-pre-peb3lzmfnlmry6k7akp6ry-1023098703070.asia-southeast1.run.app/"
	uninstallRegPath = `Software\Microsoft\Windows\CurrentVersion\Uninstall\MalihaTravelsMTI`
)

type appConfig struct {
	AppURL      string `json:"appUrl"`
	WindowWidth int    `json:"windowWidth"`
	WindowH     int    `json:"windowHeight"`
}

var (
	user32               = syscall.NewLazyDLL("user32.dll")
	gdi32                = syscall.NewLazyDLL("gdi32.dll")
	kernel32             = syscall.NewLazyDLL("kernel32.dll")
	shell32              = syscall.NewLazyDLL("shell32.dll")
	advapi32             = syscall.NewLazyDLL("advapi32.dll")
	procMessageBox       = user32.NewProc("MessageBoxW")
	procShellExec        = shell32.NewProc("ShellExecuteW")
	procRegCreate        = advapi32.NewProc("RegCreateKeyExW")
	procRegSetVal        = advapi32.NewProc("RegSetValueExW")
	procRegClose         = advapi32.NewProc("RegCloseKey")
	procRegDelete        = advapi32.NewProc("RegDeleteTreeW")
	procGetModuleHandle  = kernel32.NewProc("GetModuleHandleW")
	procDefWindowProc    = user32.NewProc("DefWindowProcW")
	procRegisterClassEx  = user32.NewProc("RegisterClassExW")
	procCreateWindowEx   = user32.NewProc("CreateWindowExW")
	procShowWindow       = user32.NewProc("ShowWindow")
	procUpdateWindow     = user32.NewProc("UpdateWindow")
	procDestroyWindow    = user32.NewProc("DestroyWindow")
	procGetSystemMetrics = user32.NewProc("GetSystemMetrics")
	procPeekMessage      = user32.NewProc("PeekMessageW")
	procTranslateMessage = user32.NewProc("TranslateMessage")
	procDispatchMessage  = user32.NewProc("DispatchMessageW")
	procBeginPaint       = user32.NewProc("BeginPaint")
	procEndPaint         = user32.NewProc("EndPaint")
	procInvalidateRect   = user32.NewProc("InvalidateRect")
	procFillRect         = user32.NewProc("FillRect")
	procCreateSolidBrush = gdi32.NewProc("CreateSolidBrush")
	procDeleteObject     = gdi32.NewProc("DeleteObject")
	procCreateFont       = gdi32.NewProc("CreateFontW")
	procSelectObject     = gdi32.NewProc("SelectObject")
	procSetTextColor     = gdi32.NewProc("SetTextColor")
	procSetBkMode        = gdi32.NewProc("SetBkMode")
	procDrawText         = user32.NewProc("DrawTextW")
)

const (
	mbOK             = 0x00000000
	mbYesNo          = 0x00000004
	mbIconInfo       = 0x00000040
	mbIconQuestion   = 0x00000020
	mbIconError      = 0x00000010
	idYes            = 6
	hkeyCurrentUser  = 0x80000001
	keyWrite         = 0x20006
	regSZ            = 1
	regDWORD         = 4
	createNoWindow   = 0x08000000
	swShowNormal     = 1
)

func utf16Ptr(s string) *uint16 {
	p, err := syscall.UTF16PtrFromString(s)
	if err != nil {
		return nil
	}
	return p
}

func messageBox(title, text string, flags uintptr) int {
	ret, _, _ := procMessageBox.Call(
		0,
		uintptr(unsafe.Pointer(utf16Ptr(text))),
		uintptr(unsafe.Pointer(utf16Ptr(title))),
		flags,
	)
	return int(ret)
}

func getConfigPath() string {
	appData := os.Getenv("APPDATA")
	if appData == "" {
		appData = os.TempDir()
	}
	return filepath.Join(appData, appFolderName, "config.json")
}

func getInstallDir() string {
	localAppData := os.Getenv("LOCALAPPDATA")
	if localAppData == "" {
		localAppData = os.TempDir()
	}
	return filepath.Join(localAppData, "Programs", appFolderName)
}

func getProfileDir() string {
	localAppData := os.Getenv("LOCALAPPDATA")
	if localAppData == "" {
		localAppData = os.TempDir()
	}
	return filepath.Join(localAppData, appFolderName, "DesktopProfile")
}

func loadConfig(urlOverride string) appConfig {
	cfg := appConfig{
		AppURL:      defaultLiveURL,
		WindowWidth: 1360,
		WindowH:     860,
	}
	p := getConfigPath()
	if data, err := os.ReadFile(p); err == nil {
		var saved appConfig
		if json.Unmarshal(data, &saved) == nil {
			if strings.HasPrefix(saved.AppURL, "http://") || strings.HasPrefix(saved.AppURL, "https://") {
				cfg.AppURL = saved.AppURL
			}
			if saved.WindowWidth >= 800 {
				cfg.WindowWidth = saved.WindowWidth
			}
			if saved.WindowH >= 600 {
				cfg.WindowH = saved.WindowH
			}
		}
	}
	if strings.HasPrefix(urlOverride, "http://") || strings.HasPrefix(urlOverride, "https://") {
		cfg.AppURL = urlOverride
		saveConfig(cfg)
	} else {
		saveConfig(cfg)
	}
	return cfg
}

func saveConfig(cfg appConfig) {
	p := getConfigPath()
	_ = os.MkdirAll(filepath.Dir(p), 0755)
	if data, err := json.MarshalIndent(cfg, "", "  "); err == nil {
		_ = os.WriteFile(p, data, 0644)
	}
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		return err
	}
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0755)
	if err != nil {
		return err
	}
	defer out.Close()
	_, err = io.Copy(out, in)
	return err
}

func psQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "''") + "'"
}

func runHiddenPowerShell(script string) {
	cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script)
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: createNoWindow}
	_ = cmd.Run()
}

func createShortcuts(targetExe, iconPath string) {
	desktopDir := filepath.Join(os.Getenv("USERPROFILE"), "Desktop")
	startMenuDir := filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs", appName)
	_ = os.MkdirAll(startMenuDir, 0755)

	desktopLnk := filepath.Join(desktopDir, appName+".lnk")
	startLnk := filepath.Join(startMenuDir, appName+".lnk")
	uninstallLnk := filepath.Join(startMenuDir, "Uninstall "+appName+".lnk")
	workDir := filepath.Dir(targetExe)

	script := fmt.Sprintf(`
$ws = New-Object -ComObject WScript.Shell;
$s1 = $ws.CreateShortcut(%s);
$s1.TargetPath = %s;
$s1.WorkingDirectory = %s;
$s1.IconLocation = %s;
$s1.Description = %s;
$s1.Save();
$s2 = $ws.CreateShortcut(%s);
$s2.TargetPath = %s;
$s2.WorkingDirectory = %s;
$s2.IconLocation = %s;
$s2.Description = %s;
$s2.Save();
$s3 = $ws.CreateShortcut(%s);
$s3.TargetPath = %s;
$s3.Arguments = '--uninstall';
$s3.WorkingDirectory = %s;
$s3.IconLocation = %s;
$s3.Description = 'Uninstall Maliha Travels (MTI)';
$s3.Save();
`,
		psQuote(desktopLnk), psQuote(targetExe), psQuote(workDir), psQuote(iconPath+",0"), psQuote("Maliha Travels International Desktop App"),
		psQuote(startLnk), psQuote(targetExe), psQuote(workDir), psQuote(iconPath+",0"), psQuote("Maliha Travels International Desktop App"),
		psQuote(uninstallLnk), psQuote(targetExe), psQuote(workDir), psQuote(iconPath+",0"),
	)
	runHiddenPowerShell(script)
}

func regSetString(hKey uintptr, name, value string) {
	val16, err := syscall.UTF16FromString(value)
	if err != nil {
		return
	}
	byteLen := uint32(len(val16) * 2)
	procRegSetVal.Call(
		hKey,
		uintptr(unsafe.Pointer(utf16Ptr(name))),
		0,
		regSZ,
		uintptr(unsafe.Pointer(&val16[0])),
		uintptr(byteLen),
	)
}

func regSetDword(hKey uintptr, name string, value uint32) {
	v := value
	procRegSetVal.Call(
		hKey,
		uintptr(unsafe.Pointer(utf16Ptr(name))),
		0,
		regDWORD,
		uintptr(unsafe.Pointer(&v)),
		4,
	)
}

func registerUninstallEntry(targetExe, iconPath string) {
	var hKey uintptr
	var disposition uint32
	ret, _, _ := procRegCreate.Call(
		hkeyCurrentUser,
		uintptr(unsafe.Pointer(utf16Ptr(uninstallRegPath))),
		0,
		0,
		0,
		keyWrite,
		0,
		uintptr(unsafe.Pointer(&hKey)),
		uintptr(unsafe.Pointer(&disposition)),
	)
	if ret != 0 || hKey == 0 {
		return
	}
	defer procRegClose.Call(hKey)

	regSetString(hKey, "DisplayName", appName)
	regSetString(hKey, "DisplayVersion", appVersion)
	regSetString(hKey, "Publisher", appPublisher)
	regSetString(hKey, "DisplayIcon", iconPath+",0")
	regSetString(hKey, "InstallLocation", filepath.Dir(targetExe))
	regSetString(hKey, "UninstallString", fmt.Sprintf(`"%s" --uninstall`, targetExe))
	regSetString(hKey, "URLInfoAbout", defaultLiveURL)
	regSetDword(hKey, "NoModify", 1)
	regSetDword(hKey, "NoRepair", 1)
	regSetDword(hKey, "EstimatedSize", 4200)
}

func installApp(selfPath string) (string, error) {
	installDir := getInstallDir()
	targetExe := filepath.Join(installDir, appExeName)
	iconPath := filepath.Join(installDir, "mti-icon.ico")

	if err := os.MkdirAll(installDir, 0755); err != nil {
		return "", err
	}
	if !strings.EqualFold(filepath.Clean(selfPath), filepath.Clean(targetExe)) {
		if err := copyFile(selfPath, targetExe); err != nil {
			return "", err
		}
	}
	if len(embeddedIcon) > 0 {
		_ = os.WriteFile(iconPath, embeddedIcon, 0644)
	}
	createShortcuts(targetExe, iconPath)
	registerUninstallEntry(targetExe, iconPath)
	return targetExe, nil
}

func uninstallApp() {
	if messageBox(appName, "Uninstall Maliha Travels (MTI) Desktop App from this PC?\n(Your account on the server will not be affected.)", mbYesNo|mbIconQuestion) != idYes {
		return
	}
	desktopLnk := filepath.Join(os.Getenv("USERPROFILE"), "Desktop", appName+".lnk")
	startMenuDir := filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs", appName)
	_ = os.Remove(desktopLnk)
	_ = os.RemoveAll(startMenuDir)

	procRegDelete.Call(hkeyCurrentUser, uintptr(unsafe.Pointer(utf16Ptr(uninstallRegPath))))

	installDir := getInstallDir()
	// Remove install folder after process exits via hidden cmd
	cmd := exec.Command("cmd.exe", "/C", fmt.Sprintf(`timeout /t 2 /nobreak >nul & rmdir /s /q "%s"`, installDir))
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: createNoWindow}
	_ = cmd.Start()

	messageBox(appName, "Maliha Travels (MTI) Desktop App has been uninstalled.", mbOK|mbIconInfo)
}

func findAppHostBrowser() string {
	pf := os.Getenv("ProgramFiles")
	pf86 := os.Getenv("ProgramFiles(x86)")
	local := os.Getenv("LOCALAPPDATA")

	candidates := []string{
		filepath.Join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(local, "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(pf, "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(local, "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
		filepath.Join(local, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
	}
	for _, p := range candidates {
		if p == "" {
			continue
		}
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	return ""
}

func launchDesktopWindow(cfg appConfig) {
	profileDir := getProfileDir()
	_ = os.MkdirAll(profileDir, 0755)

	if browser := findAppHostBrowser(); browser != "" {
		args := []string{
			"--app=" + cfg.AppURL,
			"--user-data-dir=" + profileDir,
			fmt.Sprintf("--window-size=%d,%d", cfg.WindowWidth, cfg.WindowH),
			"--no-first-run",
			"--no-default-browser-check",
			"--disable-features=TranslateUI",
		}
		cmd := exec.Command(browser, args...)
		cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: createNoWindow}
		if err := cmd.Start(); err == nil {
			return
		}
	}

	// Fallback to system default browser handler if Edge/Chrome/Brave are missing
	procShellExec.Call(
		0,
		uintptr(unsafe.Pointer(utf16Ptr("open"))),
		uintptr(unsafe.Pointer(utf16Ptr(cfg.AppURL))),
		0,
		0,
		swShowNormal,
	)
}

type winRect struct {
	Left, Top, Right, Bottom int32
}

type winPaintStruct struct {
	HDC         uintptr
	FErase      int32
	RcPaint     winRect
	FRestore    int32
	FIncUpdate  int32
	RgbReserved [32]byte
}

type winMsg struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      struct{ X, Y int32 }
}

type winWndClassEx struct {
	CbSize        uint32
	Style         uint32
	LpfnWndProc   uintptr
	CbClsExtra    int32
	CbWndExtra    int32
	HInstance     uintptr
	HIcon         uintptr
	HCursor       uintptr
	HbrBackground uintptr
	LpszMenuName  *uint16
	LpszClassName *uint16
	HIconSm       uintptr
}

var splashFrame uint32

func rgbColor(r, g, b uint32) uintptr {
	return uintptr(r | (g << 8) | (b << 16))
}

func fillColorRect(hdc uintptr, left, top, right, bottom int32, color uintptr) {
	rc := winRect{Left: left, Top: top, Right: right, Bottom: bottom}
	br, _, _ := procCreateSolidBrush.Call(color)
	if br != 0 {
		procFillRect.Call(hdc, uintptr(unsafe.Pointer(&rc)), br)
		procDeleteObject.Call(br)
	}
}

func drawCenteredText(hdc uintptr, text string, top, bottom, height int32, weight int32, color uintptr) {
	font, _, _ := procCreateFont.Call(
		uintptr(height), 0, 0, 0, uintptr(weight),
		0, 0, 0, 1, 0, 0, 5, 0,
		uintptr(unsafe.Pointer(utf16Ptr("Segoe UI"))),
	)
	oldFont := uintptr(0)
	if font != 0 {
		oldFont, _, _ = procSelectObject.Call(hdc, font)
	}
	procSetTextColor.Call(hdc, color)
	procSetBkMode.Call(hdc, 1) // TRANSPARENT
	rc := winRect{Left: 20, Top: top, Right: 540, Bottom: bottom}
	const dtCenter = 0x01
	const dtVCenter = 0x04
	const dtSingleLine = 0x20
	procDrawText.Call(
		hdc,
		uintptr(unsafe.Pointer(utf16Ptr(text))),
		^uintptr(0),
		uintptr(unsafe.Pointer(&rc)),
		dtCenter|dtVCenter|dtSingleLine,
	)
	if oldFont != 0 {
		procSelectObject.Call(hdc, oldFont)
	}
	if font != 0 {
		procDeleteObject.Call(font)
	}
}

func splashWndProc(hwnd uintptr, msg uint32, wParam, lParam uintptr) uintptr {
	const wmPaint = 0x000F
	if msg == wmPaint {
		var ps winPaintStruct
		hdc, _, _ := procBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		if hdc != 0 {
			// Deep royal navy backdrop
			fillColorRect(hdc, 0, 0, 560, 210, rgbColor(0, 2, 110))
			fillColorRect(hdc, 6, 6, 554, 204, rgbColor(6, 12, 128))

			// Animated rainbow-aurora ribbon along top & bottom
			palette := []uintptr{
				rgbColor(252, 205, 3),  // gold
				rgbColor(255, 110, 82), // coral
				rgbColor(236, 72, 153), // magenta
				rgbColor(124, 58, 237), // violet
				rgbColor(56, 189, 248), // sky
				rgbColor(16, 185, 129), // emerald
			}
			const segW = 35
			for i := int32(0); i < 16; i++ {
				c := palette[(uint32(i)+splashFrame)%uint32(len(palette))]
				fillColorRect(hdc, i*segW, 0, (i+1)*segW, 8, c)
				c2 := palette[(uint32(i)+splashFrame+3)%uint32(len(palette))]
				fillColorRect(hdc, i*segW, 202, (i+1)*segW, 210, c2)
			}

			// Gold pill badge frame
			fillColorRect(hdc, 224, 32, 336, 62, rgbColor(252, 205, 3))
			drawCenteredText(hdc, "MTI", 32, 62, 20, 800, rgbColor(0, 2, 110))

			// Animated heading text cycling accent highlight
			titleColors := []uintptr{
				rgbColor(255, 255, 255),
				rgbColor(252, 224, 92),
				rgbColor(125, 211, 252),
				rgbColor(253, 186, 214),
				rgbColor(110, 231, 183),
			}
			headingColor := titleColors[splashFrame%uint32(len(titleColors))]
			drawCenteredText(hdc, "Maliha Travels International", 74, 118, 28, 800, headingColor)
			drawCenteredText(hdc, "Desktop Edition  •  v"+appVersion, 120, 146, 15, 600, rgbColor(186, 230, 253))

			// Animated progress bar track
			fillColorRect(hdc, 110, 162, 450, 170, rgbColor(30, 41, 120))
			barEnd := int32(110 + ((splashFrame+1)*24)%340)
			if barEnd > 450 {
				barEnd = 450
			}
			fillColorRect(hdc, 110, 162, barEnd, 170, palette[splashFrame%uint32(len(palette))])

			drawCenteredText(hdc, "Launching Desktop App…", 174, 196, 13, 600, rgbColor(226, 232, 240))
		}
		procEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		return 0
	}
	ret, _, _ := procDefWindowProc.Call(hwnd, uintptr(msg), wParam, lParam)
	return ret
}

func showColorfulSplash() {
	hInst, _, _ := procGetModuleHandle.Call(0)
	clsName := utf16Ptr("MtiColorfulSplashWnd")
	wc := winWndClassEx{
		CbSize:        uint32(unsafe.Sizeof(winWndClassEx{})),
		LpfnWndProc:   syscall.NewCallback(splashWndProc),
		HInstance:     hInst,
		LpszClassName: clsName,
	}
	procRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc)))

	sw, _, _ := procGetSystemMetrics.Call(0)
	sh, _, _ := procGetSystemMetrics.Call(1)
	const w, h = 560, 210
	x := (int(sw) - w) / 2
	y := (int(sh) - h) / 2
	if x < 0 {
		x = 0
	}
	if y < 0 {
		y = 0
	}

	const wsPopup = 0x80000000
	const wsVisible = 0x10000000
	const wsExTopmost = 0x00000008
	const wsExToolWindow = 0x00000080

	hwnd, _, _ := procCreateWindowEx.Call(
		wsExTopmost|wsExToolWindow,
		uintptr(unsafe.Pointer(clsName)),
		uintptr(unsafe.Pointer(utf16Ptr(appDisplayTitle))),
		wsPopup|wsVisible,
		uintptr(x), uintptr(y), w, h,
		0, 0, hInst, 0,
	)
	if hwnd == 0 {
		return
	}
	procShowWindow.Call(hwnd, swShowNormal)
	procUpdateWindow.Call(hwnd)

	var msg winMsg
	const pmRemove = 1
	for step := 0; step < 14; step++ {
		splashFrame = uint32(step)
		procInvalidateRect.Call(hwnd, 0, 0)
		for {
			has, _, _ := procPeekMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0, pmRemove)
			if has == 0 {
				break
			}
			procTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
			procDispatchMessage.Call(uintptr(unsafe.Pointer(&msg)))
		}
		time.Sleep(95 * time.Millisecond)
	}
	procDestroyWindow.Call(hwnd)
}

func main() {
	var doInstall, doUninstall, portable bool
	var urlOverride string
	for _, arg := range os.Args[1:] {
		lower := strings.ToLower(strings.TrimSpace(arg))
		switch {
		case lower == "--install" || lower == "/install":
			doInstall = true
		case lower == "--uninstall" || lower == "/uninstall":
			doUninstall = true
		case lower == "--portable" || lower == "--no-prompt":
			portable = true
		case strings.HasPrefix(lower, "--url="):
			urlOverride = strings.TrimSpace(arg[len("--url="):])
		}
	}

	if doUninstall {
		uninstallApp()
		return
	}

	cfg := loadConfig(urlOverride)
	selfPath, err := os.Executable()
	if err != nil {
		launchDesktopWindow(cfg)
		return
	}

	installExe := filepath.Join(getInstallDir(), appExeName)
	runningFromInstalled := strings.EqualFold(filepath.Clean(selfPath), filepath.Clean(installExe))

	if doInstall {
		target, err := installApp(selfPath)
		if err != nil {
			messageBox(appDisplayTitle, "Installation failed: "+err.Error(), mbOK|mbIconError)
			return
		}
		_ = target
		messageBox(appDisplayTitle, fmt.Sprintf("Maliha Travels International — MTI Desktop App v%s installed successfully!\n\nDesktop & Start Menu shortcuts are ready. Launching app now...", appVersion), mbOK|mbIconInfo)
		showColorfulSplash()
		launchDesktopWindow(cfg)
		return
	}

	if !runningFromInstalled && !portable {
		ans := messageBox(
			appDisplayTitle+" — Setup v"+appVersion,
			"Install Maliha Travels International — MTI Desktop App on this computer?\n\n"+
				"• Yes — Install permanently (Desktop & Start Menu shortcuts + persistent login + Uninstall entry)\n"+
				"• No — Open directly right now without installing",
			mbYesNo|mbIconQuestion,
		)
		if ans == idYes {
			if _, err := installApp(selfPath); err != nil {
				messageBox(appDisplayTitle, "Could not complete install ("+err.Error()+"). Launching directly instead.", mbOK|mbIconInfo)
			}
		}
	}

	showColorfulSplash()
	launchDesktopWindow(cfg)
}
