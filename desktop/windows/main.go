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

//go:embed mti-splash-96.rgba
var embeddedSplashLogoRGBA []byte

const (
	appName          = "Maliha Travels (MTI)"
	appDisplayTitle  = "Maliha Travels International — MTI"
	appFolderName    = "MalihaTravelsMTI"
	appExeName       = "MalihaTravelsMTI.exe"
	appVersion       = "2.5.2"
	appPublisher     = "Maliha Travels International"
	defaultLiveURL   = "https://ais-pre-peb3lzmfnlmry6k7akp6ry-1023098703070.asia-southeast1.run.app/"
	uninstallRegPath = `Software\Microsoft\Windows\CurrentVersion\Uninstall\MalihaTravelsMTI`
	splashLogoSize   = 96
)

type appConfig struct {
	AppURL      string `json:"appUrl"`
	WindowWidth int    `json:"windowWidth"`
	WindowH     int    `json:"windowHeight"`
}

var (
	user32                = syscall.NewLazyDLL("user32.dll")
	gdi32                 = syscall.NewLazyDLL("gdi32.dll")
	dwmapi                = syscall.NewLazyDLL("dwmapi.dll")
	kernel32              = syscall.NewLazyDLL("kernel32.dll")
	shell32               = syscall.NewLazyDLL("shell32.dll")
	advapi32              = syscall.NewLazyDLL("advapi32.dll")
	procMessageBox        = user32.NewProc("MessageBoxW")
	procShellExec         = shell32.NewProc("ShellExecuteW")
	procRegCreate         = advapi32.NewProc("RegCreateKeyExW")
	procRegSetVal         = advapi32.NewProc("RegSetValueExW")
	procRegClose          = advapi32.NewProc("RegCloseKey")
	procRegDelete         = advapi32.NewProc("RegDeleteTreeW")
	procGetModuleHandle   = kernel32.NewProc("GetModuleHandleW")
	procDefWindowProc     = user32.NewProc("DefWindowProcW")
	procRegisterClassEx   = user32.NewProc("RegisterClassExW")
	procCreateWindowEx    = user32.NewProc("CreateWindowExW")
	procShowWindow        = user32.NewProc("ShowWindow")
	procUpdateWindow      = user32.NewProc("UpdateWindow")
	procDestroyWindow     = user32.NewProc("DestroyWindow")
	procIsWindow          = user32.NewProc("IsWindow")
	procIsWindowVisible   = user32.NewProc("IsWindowVisible")
	procEnumWindows       = user32.NewProc("EnumWindows")
	procGetWindowText     = user32.NewProc("GetWindowTextW")
	procSendMessage       = user32.NewProc("SendMessageW")
	procLoadImage         = user32.NewProc("LoadImageW")
	procGetSystemMetrics  = user32.NewProc("GetSystemMetrics")
	procPeekMessage       = user32.NewProc("PeekMessageW")
	procTranslateMessage  = user32.NewProc("TranslateMessage")
	procDispatchMessage   = user32.NewProc("DispatchMessageW")
	procBeginPaint        = user32.NewProc("BeginPaint")
	procEndPaint          = user32.NewProc("EndPaint")
	procInvalidateRect    = user32.NewProc("InvalidateRect")
	procFillRect          = user32.NewProc("FillRect")
	procCreateSolidBrush  = gdi32.NewProc("CreateSolidBrush")
	procDeleteObject      = gdi32.NewProc("DeleteObject")
	procCreateFont        = gdi32.NewProc("CreateFontW")
	procSelectObject      = gdi32.NewProc("SelectObject")
	procSetTextColor      = gdi32.NewProc("SetTextColor")
	procSetBkMode         = gdi32.NewProc("SetBkMode")
	procSetDIBitsToDevice = gdi32.NewProc("SetDIBitsToDevice")
	procDrawText          = user32.NewProc("DrawTextW")
	procDwmSetWindowAttr  = dwmapi.NewProc("DwmSetWindowAttribute")
)

const (
	mbOK           = 0x00000000
	mbYesNo        = 0x00000004
	mbIconInfo     = 0x00000040
	mbIconQuestion = 0x00000020
	mbIconError    = 0x00000010
	idYes          = 6
	hkeyCurrentUser = 0x80000001
	keyWrite       = 0x20006
	regSZ          = 1
	regDWORD       = 4
	createNoWindow = 0x08000000
	swShowNormal   = 1

	wmSetIcon          = 0x0080
	iconSmall          = 0
	iconBig            = 1
	imageIcon          = 1
	lrLoadFromFile     = 0x00000010
	dwmwaBorderColor   = 34
	dwmwaCaptionColor  = 35
	dwmwaTextColor     = 36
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

func getIconFilePath() string {
	installIcon := filepath.Join(getInstallDir(), "mti-icon.ico")
	if len(embeddedIcon) > 0 {
		if err := os.MkdirAll(filepath.Dir(installIcon), 0755); err == nil {
			_ = os.WriteFile(installIcon, embeddedIcon, 0644)
			return installIcon
		}
		tmpIcon := filepath.Join(os.TempDir(), "mti-icon.ico")
		_ = os.WriteFile(tmpIcon, embeddedIcon, 0644)
		return tmpIcon
	}
	return installIcon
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
	}
	saveConfig(cfg)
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
		psQuote(desktopLnk), psQuote(targetExe), psQuote(workDir), psQuote(iconPath+",0"), psQuote("Maliha Travels International — MTI Desktop App"),
		psQuote(startLnk), psQuote(targetExe), psQuote(workDir), psQuote(iconPath+",0"), psQuote("Maliha Travels International — MTI Desktop App"),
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

	regSetString(hKey, "DisplayName", appDisplayTitle)
	regSetString(hKey, "DisplayVersion", appVersion)
	regSetString(hKey, "Publisher", appPublisher)
	regSetString(hKey, "DisplayIcon", iconPath+",0")
	regSetString(hKey, "InstallLocation", filepath.Dir(targetExe))
	regSetString(hKey, "UninstallString", fmt.Sprintf(`"%s" --uninstall`, targetExe))
	regSetString(hKey, "URLInfoAbout", defaultLiveURL)
	regSetDword(hKey, "NoModify", 1)
	regSetDword(hKey, "NoRepair", 1)
	regSetDword(hKey, "EstimatedSize", 4400)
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
	if messageBox(appDisplayTitle, "Uninstall Maliha Travels International — MTI Desktop App from this PC?\n(Your account on the server will not be affected.)", mbYesNo|mbIconQuestion) != idYes {
		return
	}
	desktopLnk := filepath.Join(os.Getenv("USERPROFILE"), "Desktop", appName+".lnk")
	startMenuDir := filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs", appName)
	_ = os.Remove(desktopLnk)
	_ = os.RemoveAll(startMenuDir)

	procRegDelete.Call(hkeyCurrentUser, uintptr(unsafe.Pointer(utf16Ptr(uninstallRegPath))))

	installDir := getInstallDir()
	cmd := exec.Command("cmd.exe", "/C", fmt.Sprintf(`timeout /t 2 /nobreak >nul & rmdir /s /q "%s"`, installDir))
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: createNoWindow}
	_ = cmd.Start()

	messageBox(appDisplayTitle, "Maliha Travels International — MTI Desktop App has been uninstalled.", mbOK|mbIconInfo)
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

func loadMultiResIcons(iconPath string) (smallIcon, bigIcon uintptr) {
	if iconPath == "" {
		return 0, 0
	}
	p := uintptr(unsafe.Pointer(utf16Ptr(iconPath)))
	smallIcon, _, _ = procLoadImage.Call(0, p, imageIcon, 16, 16, lrLoadFromFile)
	bigIcon, _, _ = procLoadImage.Call(0, p, imageIcon, 48, 48, lrLoadFromFile)
	return smallIcon, bigIcon
}

func dwmSetColor(hwnd uintptr, attr uint32, colorRef uint32) {
	c := colorRef
	procDwmSetWindowAttr.Call(hwnd, uintptr(attr), uintptr(unsafe.Pointer(&c)), 4)
}

var foundAppHwnd uintptr

func findMtiAppWindowCallback(hwnd uintptr, lParam uintptr) uintptr {
	vis, _, _ := procIsWindowVisible.Call(hwnd)
	if vis == 0 {
		return 1
	}
	buf := make([]uint16, 256)
	n, _, _ := procGetWindowText.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if n == 0 {
		return 1
	}
	title := syscall.UTF16ToString(buf[:n])
	if strings.Contains(title, "Maliha Travels") {
		foundAppHwnd = hwnd
		return 0 // stop enumeration
	}
	return 1
}

// Finds the launched Edge/Chrome app window, applies the official multi-resolution MTI crest
// icon to its top-left title bar, colors the Windows 10/11 title bar Royal Navy with Gold text,
// and gently animates the window's glowing border accent across the MTI rainbow palette.
func brandAndAnimateDesktopWindow(iconPath string) {
	cb := syscall.NewCallback(findMtiAppWindowCallback)
	var hwnd uintptr
	for attempt := 0; attempt < 40; attempt++ {
		foundAppHwnd = 0
		procEnumWindows.Call(cb, 0)
		if foundAppHwnd != 0 {
			hwnd = foundAppHwnd
			break
		}
		time.Sleep(250 * time.Millisecond)
	}
	if hwnd == 0 {
		return
	}

	smallIcon, bigIcon := loadMultiResIcons(iconPath)
	if smallIcon != 0 {
		procSendMessage.Call(hwnd, wmSetIcon, iconSmall, smallIcon)
	}
	if bigIcon != 0 {
		procSendMessage.Call(hwnd, wmSetIcon, iconBig, bigIcon)
	}

	// Crisp deep jewel-tone caption palette keeping Gold/White title text highly legible
	captionColors := []uint32{
		uint32(rgbColor(0, 2, 110)),   // Royal Navy
		uint32(rgbColor(14, 30, 128)), // Deep Sapphire
		uint32(rgbColor(11, 58, 108)), // Oceanic Cyan-Navy
		uint32(rgbColor(46, 16, 101)), // Royal Indigo
	}
	// Vibrant prism glow cycling smoothly along the native Windows 11 border
	borderColors := []uint32{
		uint32(rgbColor(56, 189, 248)), // Sky Cyan
		uint32(rgbColor(252, 205, 3)),  // MTI Gold
		uint32(rgbColor(16, 185, 129)), // Emerald
		uint32(rgbColor(236, 72, 153)), // Magenta
		uint32(rgbColor(139, 92, 246)), // Violet
		uint32(rgbColor(249, 115, 22)), // Coral
	}
	textGold := uint32(rgbColor(252, 205, 3))

	dwmSetColor(hwnd, dwmwaTextColor, textGold)
	dwmSetColor(hwnd, dwmwaCaptionColor, captionColors[0])
	dwmSetColor(hwnd, dwmwaBorderColor, borderColors[0])

	tick := 0
	for {
		alive, _, _ := procIsWindow.Call(hwnd)
		if alive == 0 {
			return
		}
		// Keep icon locked even if Chromium refreshes tab favicon metadata
		if tick%4 == 0 {
			if smallIcon != 0 {
				procSendMessage.Call(hwnd, wmSetIcon, iconSmall, smallIcon)
			}
			if bigIcon != 0 {
				procSendMessage.Call(hwnd, wmSetIcon, iconBig, bigIcon)
			}
		}
		dwmSetColor(hwnd, dwmwaBorderColor, borderColors[tick%len(borderColors)])
		if tick%3 == 0 {
			dwmSetColor(hwnd, dwmwaCaptionColor, captionColors[(tick/3)%len(captionColors)])
		}
		tick++
		time.Sleep(850 * time.Millisecond)
	}
}

func launchDesktopWindow(cfg appConfig, iconPath string) bool {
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
			// Hold briefly inside the launcher process to style & animate the native OS title bar
			brandAndAnimateDesktopWindow(iconPath)
			return true
		}
	}

	procShellExec.Call(
		0,
		uintptr(unsafe.Pointer(utf16Ptr("open"))),
		uintptr(unsafe.Pointer(utf16Ptr(cfg.AppURL))),
		0,
		0,
		swShowNormal,
	)
	return false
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

type bitmapInfoHeader struct {
	BiSize          uint32
	BiWidth         int32
	BiHeight        int32
	BiPlanes        uint16
	BiBitCount      uint16
	BiCompression   uint32
	BiSizeImage     uint32
	BiXPelsPerMeter int32
	BiYPelsPerMeter int32
	BiClrUsed       uint32
	BiClrImportant  uint32
}

var (
	splashFrame    uint32
	splashBGRA96   []byte
	splashIconPath string
)

func prepareSplashLogoBGRA() {
	expected := splashLogoSize * splashLogoSize * 4
	if len(embeddedSplashLogoRGBA) != expected {
		return
	}
	// Pre-composite RGBA onto the Royal Navy splash card (#00026E) as top-down BGRA DIB pixels
	const bgR, bgG, bgB = 6, 12, 128
	buf := make([]byte, expected)
	for i := 0; i < expected; i += 4 {
		r := int(embeddedSplashLogoRGBA[i])
		g := int(embeddedSplashLogoRGBA[i+1])
		b := int(embeddedSplashLogoRGBA[i+2])
		a := int(embeddedSplashLogoRGBA[i+3])
		inv := 255 - a
		outR := (r*a + bgR*inv) / 255
		outG := (g*a + bgG*inv) / 255
		outB := (b*a + bgB*inv) / 255
		buf[i] = byte(outB)
		buf[i+1] = byte(outG)
		buf[i+2] = byte(outR)
		buf[i+3] = 255
	}
	splashBGRA96 = buf
}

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

func drawTextRect(hdc uintptr, text string, left, top, right, bottom, height, weight int32, color uintptr, align uint32) {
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
	rc := winRect{Left: left, Top: top, Right: right, Bottom: bottom}
	const dtVCenter = 0x04
	const dtSingleLine = 0x20
	procDrawText.Call(
		hdc,
		uintptr(unsafe.Pointer(utf16Ptr(text))),
		^uintptr(0),
		uintptr(unsafe.Pointer(&rc)),
		uintptr(align|dtVCenter|dtSingleLine),
	)
	if oldFont != 0 {
		procSelectObject.Call(hdc, oldFont)
	}
	if font != 0 {
		procDeleteObject.Call(font)
	}
}

func drawSplashLogo(hdc uintptr, dstX, dstY int32) {
	if len(splashBGRA96) == 0 {
		return
	}
	bih := bitmapInfoHeader{
		BiSize:        uint32(unsafe.Sizeof(bitmapInfoHeader{})),
		BiWidth:       splashLogoSize,
		BiHeight:      -splashLogoSize, // negative = top-down DIB
		BiPlanes:      1,
		BiBitCount:    32,
		BiCompression: 0, // BI_RGB
	}
	procSetDIBitsToDevice.Call(
		hdc,
		uintptr(dstX), uintptr(dstY),
		splashLogoSize, splashLogoSize,
		0, 0, 0, splashLogoSize,
		uintptr(unsafe.Pointer(&splashBGRA96[0])),
		uintptr(unsafe.Pointer(&bih)),
		0, // DIB_RGB_COLORS
	)
}

func splashWndProc(hwnd uintptr, msg uint32, wParam, lParam uintptr) uintptr {
	const wmPaint = 0x000F
	if msg == wmPaint {
		var ps winPaintStruct
		hdc, _, _ := procBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		if hdc != 0 {
			const w, h = 600, 224
			// Outer royal navy frame + inner sapphire card
			fillColorRect(hdc, 0, 0, w, h, rgbColor(0, 2, 110))
			fillColorRect(hdc, 6, 8, w-6, h-8, rgbColor(6, 12, 128))

			// Animated rainbow-aurora ribbons along top & bottom edges
			palette := []uintptr{
				rgbColor(56, 189, 248), // sky
				rgbColor(252, 205, 3),  // gold
				rgbColor(16, 185, 129), // emerald
				rgbColor(236, 72, 153), // magenta
				rgbColor(139, 92, 246), // violet
				rgbColor(249, 115, 22), // coral
			}
			const segCount = 20
			const segW = w / segCount
			for i := int32(0); i < segCount; i++ {
				cTop := palette[(uint32(i)+splashFrame)%uint32(len(palette))]
				cBot := palette[(uint32(i)+splashFrame+3)%uint32(len(palette))]
				fillColorRect(hdc, i*segW, 0, (i+1)*segW, 9, cTop)
				fillColorRect(hdc, i*segW, h-9, (i+1)*segW, h, cBot)
			}

			// Glowing animated halo around the official MTI shield logo on the left
			haloColor := palette[splashFrame%uint32(len(palette))]
			fillColorRect(hdc, 28, 52, 134, 158, haloColor)
			fillColorRect(hdc, 32, 56, 130, 154, rgbColor(6, 12, 128))
			drawSplashLogo(hdc, 33, 57)

			// Animated colorful title text next to logo
			titleColors := []uintptr{
				rgbColor(255, 255, 255),
				rgbColor(252, 224, 92),
				rgbColor(125, 211, 252),
				rgbColor(249, 168, 212),
				rgbColor(110, 231, 183),
			}
			headingColor := titleColors[splashFrame%uint32(len(titleColors))]
			const dtLeft = 0x00
			const dtCenter = 0x01

			// MTI Gold Pill Badge + Tagline
			fillColorRect(hdc, 156, 46, 220, 72, rgbColor(252, 205, 3))
			drawTextRect(hdc, "MTI", 156, 46, 220, 72, 18, 900, rgbColor(0, 2, 110), dtCenter)
			drawTextRect(hdc, "INTERNATIONAL  •  AIRWAYS & HOLIDAYS", 232, 46, 572, 72, 12, 800, rgbColor(125, 211, 252), dtLeft)

			// Flagship animated brand heading
			drawTextRect(hdc, "Maliha Travels International", 156, 76, 574, 122, 31, 800, headingColor, dtLeft)
			drawTextRect(hdc, "Computer Desktop Edition  •  v"+appVersion+"  •  Live Flights, Hotels & Visa", 156, 122, 574, 148, 14, 600, rgbColor(226, 232, 240), dtLeft)

			// Animated multi-color progress track
			fillColorRect(hdc, 156, 160, 562, 172, rgbColor(24, 34, 110))
			barFillMax := int32(562 - 156)
			barSpan := int32(110)
			start := int32((splashFrame * 34) % uint32(barFillMax-barSpan+40))
			barL := int32(156) + start
			barR := barL + barSpan
			if barR > 562 {
				barR = 562
			}
			if barL < 156 {
				barL = 156
			}
			fillColorRect(hdc, barL, 160, barR, 172, palette[(splashFrame+1)%uint32(len(palette))])

			drawTextRect(hdc, "Launching branded desktop window with live titlebar…", 156, 178, 562, 202, 12, 600, rgbColor(186, 230, 253), dtLeft)
		}
		procEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		return 0
	}
	ret, _, _ := procDefWindowProc.Call(hwnd, uintptr(msg), wParam, lParam)
	return ret
}

func showColorfulSplash() {
	prepareSplashLogoBGRA()
	hInst, _, _ := procGetModuleHandle.Call(0)
	clsName := utf16Ptr("MtiColorfulSplashWnd252")
	smallIcon, bigIcon := loadMultiResIcons(splashIconPath)
	wc := winWndClassEx{
		CbSize:        uint32(unsafe.Sizeof(winWndClassEx{})),
		LpfnWndProc:   syscall.NewCallback(splashWndProc),
		HInstance:     hInst,
		HIcon:         bigIcon,
		HIconSm:       smallIcon,
		LpszClassName: clsName,
	}
	procRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc)))

	sw, _, _ := procGetSystemMetrics.Call(0)
	sh, _, _ := procGetSystemMetrics.Call(1)
	const w, h = 600, 224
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
	for step := 0; step < 18; step++ {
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
		time.Sleep(85 * time.Millisecond)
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
	iconPath := getIconFilePath()
	splashIconPath = iconPath

	selfPath, err := os.Executable()
	if err != nil {
		launchDesktopWindow(cfg, iconPath)
		return
	}

	installExe := filepath.Join(getInstallDir(), appExeName)
	runningFromInstalled := strings.EqualFold(filepath.Clean(selfPath), filepath.Clean(installExe))

	if doInstall {
		if _, err := installApp(selfPath); err != nil {
			messageBox(appDisplayTitle, "Installation failed: "+err.Error(), mbOK|mbIconError)
			return
		}
		iconPath = filepath.Join(getInstallDir(), "mti-icon.ico")
		splashIconPath = iconPath
		messageBox(appDisplayTitle, fmt.Sprintf("Maliha Travels International — MTI Desktop App v%s installed successfully!\n\nDesktop & Start Menu shortcuts are ready with the new colorful animated logo & titlebar. Launching app now...", appVersion), mbOK|mbIconInfo)
		showColorfulSplash()
		launchDesktopWindow(cfg, iconPath)
		return
	}

	if !runningFromInstalled && !portable {
		ans := messageBox(
			appDisplayTitle+" — Setup v"+appVersion,
			"Install Maliha Travels International — MTI Desktop App on this computer?\n\n"+
				"• Yes — Install permanently (Multi-res MTI logo + colored animated titlebar + shortcuts + persistent login)\n"+
				"• No — Open directly right now without installing",
			mbYesNo|mbIconQuestion,
		)
		if ans == idYes {
			if _, err := installApp(selfPath); err != nil {
				messageBox(appDisplayTitle, "Could not complete install ("+err.Error()+"). Launching directly instead.", mbOK|mbIconInfo)
			} else {
				iconPath = filepath.Join(getInstallDir(), "mti-icon.ico")
				splashIconPath = iconPath
			}
		}
	}

	showColorfulSplash()
	launchDesktopWindow(cfg, iconPath)
}
