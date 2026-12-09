(() => {
  const STORAGE_KEY = "drak-karaoke-docs-lang";

  const copy = {
    vi: {
      docTitle: "Drak Karaoke — Hệ thống Karaoke tại nhà cho Smart TV & Điện thoại",
      docDescription:
        "Biến Smart TV và điện thoại thành dàn karaoke tại nhà với hàng chờ thời gian thực, quét QR tham gia ngay và tìm bài hát YouTube.",
      navHow: "Cách hoạt động",
      navDual: "TV & Điện thoại",
      navFeatures: "Tính năng",
      navDeploy: "Tự triển khai",
      navOpenApp: "Mở TV",
      heroBadge: "Miễn phí · Mã nguồn mở · Không cần cài ứng dụng",
      heroTitleStart: "Biến Smart TV thành ",
      heroTitleAccent: "phòng Karaoke tại nhà",
      heroSubtitle:
        "Mở TV, quét mã QR bằng điện thoại để tìm bài YouTube, xếp hàng chờ và hát cùng gia đình hoặc bạn bè — mọi thứ đồng bộ tức thì theo thời gian thực.",
      heroCtaPrimary: "Mở Drak Karaoke trên TV",
      heroCtaSecondary: "Xem trên GitHub",
      heroMeta1: "Quét QR bằng camera điện thoại",
      heroMeta2: "Hỗ trợ Smart TV / Android TV / Hisense",
      heroMeta3: "Song ngữ Việt / Anh & Tìm bằng giọng nói",
      howKicker: "Hướng dẫn sử dụng",
      howTitle: "Chỉ 3 bước để bắt đầu hát",
      howSubtitle:
        "Bất kỳ ai trong phòng khách đều có thể quét mã QR trên màn hình TV và thêm bài hát từ trình duyệt điện thoại.",
      diagramAlt: "Sơ đồ 3 bước sử dụng Drak Karaoke",
      step1Title: "Mở TV & Tạo phòng",
      step1Desc:
        "Truy cập /tv trên trình duyệt Smart TV (hoặc laptop cắm TV) và bấm Tạo Phòng để nhận mã phòng 6 ký tự cùng mã QR.",
      step2Title: "Quét QR & Chọn bài hát",
      step2Desc:
        "Dùng camera điện thoại quét mã QR trên góc TV, tìm bài karaoke trên YouTube bằng gõ phím hoặc micro giọng nói.",
      step3Title: "Phát trực tiếp & Hát cùng nhau",
      step3Desc:
        "TV tự động phát bài hát, hiển thị danh sách Tiếp theo, vỗ tay chấm điểm khi kết thúc và hỗ trợ nhiều người cùng chọn bài.",
      dualKicker: "Thiết kế hai màn hình",
      dualTitle: "Tối ưu riêng cho TV phòng khách & Điện thoại cầm tay",
      dualSubtitle:
        "Giao diện TV nền đen rạp chiếu giảm chói mắt, còn giao diện điện thoại sáng rõ dễ bấm ngay dưới ánh đèn.",
      tvPill: "Giao diện TV · /tv",
      tvTitle: "Màn hình lớn cho TV & Máy chiếu",
      tvLi1: "Nền đen toàn phần kèm trình phát YouTube chuẩn màn hình rộng 16:9.",
      tvLi2: "Mã QR hiển thị cố định ở góc phải bằng Canvas chống lỗi đảo màu trên Hisense / Android TV.",
      tvLi3: "Hiển thị danh sách khách đang tham gia, hàng chờ bài hát và bảng chấm điểm vui.",
      mobilePill: "Điều khiển · /mobile",
      mobileTitle: "Chọn bài từ mọi điện thoại",
      mobileLi1: "Quét QR để tự động điền mã phòng 6 ký tự hoặc nhập mã thủ công.",
      mobileLi2: "Tìm bài hát YouTube tích hợp sẵn micro tìm kiếm giọng nói tiếng Việt & tiếng Anh.",
      mobileLi3: "Xem hàng chờ trực tiếp, thêm bài mới hoặc xóa bài sai ngay tức thì.",
      featuresKicker: "Tính năng nổi bật",
      featuresTitle: "Ổn định cho cả buổi tiệc dài",
      f1Title: "Không cần cài app",
      f1Desc:
        "Chạy hoàn toàn trên trình duyệt TV, iOS Safari và Android Chrome qua một đường dẫn duy nhất.",
      f2Title: "Tìm kiếm YouTube & Giọng nói",
      f2Desc:
        "Tự động nối từ khóa karaoke, hiển thị thời lượng, ảnh thu nhỏ và xoay vòng nhiều khóa Google API.",
      f3Title: "Đồng bộ WebSocket thời gian thực",
      f3Desc:
        "Heartbeat mỗi 25-30 giây giữ kết nối bền vững qua Cloudflare và tự động kết nối lại nếu mạng chập chờn.",
      f4Title: "Tối ưu cho trình duyệt Smart TV",
      f4Desc:
        "Tự khai báo color-scheme và render QR trên Canvas giúp tránh hoàn toàn lỗi ô trắng do Force Dark Mode.",
      f5Title: "Chấm điểm & Vỗ tay giải trí",
      f5Desc:
        "Mỗi khi kết thúc bài hát, màn hình hiển thị điểm số kèm hiệu ứng vỗ tay trước khi chuyển bài tiếp theo.",
      f6Title: "Tự host trọn gói bằng Docker",
      f6Desc:
        "Kèm PostgreSQL, Caddy HTTPS, script sao lưu dữ liệu hằng ngày và bộ kiểm thử tự động TDD.",
      deployKicker: "Mã nguồn mở & Tự vận hành",
      deployTitle: "Triển khai trên VPS chỉ trong vài phút",
      deployDesc:
        "Bạn có thể dùng trực tiếp bản chạy thử hoặc tự cài đặt Drak Karaoke trên VPS / máy chủ gia đình với Docker Compose và tên miền riêng.",
      deployReleaseBtn: "Tải bản phát hành v1.0.0",
      copyBtn: "Sao chép",
      copiedBtn: "Đã chép!",
      footerText: "Drak Karaoke — Hệ thống Karaoke tại nhà mã nguồn mở (MIT).",
      footerApp: "Mở ứng dụng",
      footerRepo: "Mã nguồn GitHub",
      footerReleases: "Bản phát hành",
    },
    en: {
      docTitle: "Drak Karaoke — Real-time Home Karaoke for Smart TV & Mobile",
      docDescription:
        "Turn any Smart TV and smartphones into a live home karaoke system with instant QR room join, YouTube search, and WebSocket sync.",
      navHow: "How it works",
      navDual: "TV & Mobile",
      navFeatures: "Features",
      navDeploy: "Self-host",
      navOpenApp: "Open TV",
      heroBadge: "Free · Open Source · No App Install Required",
      heroTitleStart: "Turn any Smart TV into a ",
      heroTitleAccent: "Home Karaoke Room",
      heroSubtitle:
        "Open the TV screen, scan the QR code with your phone to search YouTube karaoke tracks, and build a shared live queue with family and friends.",
      heroCtaPrimary: "Launch Drak Karaoke TV",
      heroCtaSecondary: "View on GitHub",
      heroMeta1: "Instant QR scan with phone camera",
      heroMeta2: "Tested on Hisense / Android TV & Desktop",
      heroMeta3: "Vietnamese / English UI & Voice Search",
      howKicker: "End-User Guide",
      howTitle: "Ready to sing in 3 simple steps",
      howSubtitle:
        "Everyone in the living room can scan the TV QR code and queue songs from their own phone browser.",
      diagramAlt: "3-step workflow diagram showing how Drak Karaoke works",
      step1Title: "Open TV & Create Room",
      step1Desc:
        "Open /tv on your Smart TV browser (or a laptop connected via HDMI) and click Create Room to get a 6-character code and QR.",
      step2Title: "Scan QR & Queue Songs",
      step2Desc:
        "Scan the corner QR code with any phone camera, then search YouTube by typing or using voice input.",
      step3Title: "Play Live & Sing Together",
      step3Desc:
        "Videos play automatically on the TV alongside the Up Next strip, playback controls, and end-of-song applause scores.",
      dualKicker: "Dual-Screen Experience",
      dualTitle: "Purpose-built for the Living Room TV and Phone Remote",
      dualSubtitle:
        "Dark cinema contrast on the big screen pairs with a crisp high-legibility mobile remote in your hand.",
      tvPill: "TV Display · /tv",
      tvTitle: "Widescreen Big-Screen Player",
      tvLi1: "Pure obsidian dark interface with a 16:9 YouTube IFrame video stage.",
      tvLi2: "Canvas-rendered corner QR with Force-Dark isolation for Hisense and Android TV browsers.",
      tvLi3: "Live connected guest badges, Up Next queue strip, and playful score overlay.",
      mobilePill: "Mobile Remote · /mobile",
      mobileTitle: "Queue Songs from Any Phone",
      mobileLi1: "QR deep-link pre-fills the 6-character room code automatically.",
      mobileLi2: "YouTube karaoke search with built-in Vietnamese and English Web Speech voice input.",
      mobileLi3: "Live queue tab lets guests monitor playback or remove accidental additions.",
      featuresKicker: "Key Capabilities",
      featuresTitle: "Built for uninterrupted party sessions",
      f1Title: "Zero App Installation",
      f1Desc:
        "Runs in Smart TV browsers, iOS Safari, and Android Chrome directly from one link.",
      f2Title: "YouTube Search & Voice Input",
      f2Desc:
        "Appends karaoke keywords, displays durations and thumbnails, and rotates multiple Google API keys.",
      f3Title: "Resilient WebSocket Sync",
      f3Desc:
        "25-30s keepalive heartbeats prevent proxy drops and automatically reconnect after sleep or network blips.",
      f4Title: "Smart TV Browser Safe",
      f4Desc:
        "Explicit color-scheme metadata and isolated Canvas QR rendering eliminate solid-white Force Dark squares.",
      f5Title: "Applause & Scoring",
      f5Desc:
        "Shows a fun performance score with applause audio after each track before advancing to the next singer.",
      f6Title: "One-Stack Docker Self-Hosting",
      f6Desc:
        "Includes PostgreSQL, Caddy HTTPS reverse proxy, daily database backups, and automated TDD verification.",
      deployKicker: "Open Source & Self-Hosted",
      deployTitle: "Deploy on your own VPS in minutes",
      deployDesc:
        "Try the hosted instance right away or run Drak Karaoke on your own Ubuntu server with Docker Compose and Caddy.",
      deployReleaseBtn: "Release v1.0.0",
      copyBtn: "Copy",
      copiedBtn: "Copied!",
      footerText: "Drak Karaoke — Open-source Home Karaoke System (MIT).",
      footerApp: "Open App",
      footerRepo: "GitHub Repo",
      footerReleases: "Releases",
    },
  };

  function resolveInitialLang() {
    const params = new URLSearchParams(window.location.search);
    const urlLang = params.get("lang");
    if (urlLang === "vi" || urlLang === "en") return urlLang;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "vi" || saved === "en") return saved;
    } catch {}
    return "vi";
  }

  let currentLang = resolveInitialLang();

  function applyLanguage(lang) {
    currentLang = lang === "en" ? "en" : "vi";
    const dict = copy[currentLang];

    document.documentElement.lang = currentLang;
    document.title = dict.docTitle;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute("content", dict.docDescription);
    }

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key && key in dict) {
        el.textContent = dict[key];
      }
    });

    const diagram = document.getElementById("workflow-diagram");
    if (diagram) {
      diagram.setAttribute(
        "src",
        currentLang === "vi" ? "./images/how-it-works-vi.svg" : "./images/how-it-works.svg",
      );
      diagram.setAttribute("alt", dict.diagramAlt);
    }

    document.querySelectorAll("[data-lang-pill]").forEach((pill) => {
      const pillLang = pill.getAttribute("data-lang-pill");
      pill.classList.toggle("active", pillLang === currentLang);
    });

    try {
      window.localStorage.setItem(STORAGE_KEY, currentLang);
    } catch {}
  }

  document.addEventListener("DOMContentLoaded", () => {
    applyLanguage(currentLang);

    const toggleBtn = document.getElementById("lang-toggle");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        applyLanguage(currentLang === "vi" ? "en" : "vi");
      });
    }

    const copyBtn = document.getElementById("copy-deploy");
    const deployCode = document.getElementById("deploy-code");
    if (copyBtn && deployCode) {
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(deployCode.textContent || "");
          copyBtn.textContent = copy[currentLang].copiedBtn;
          setTimeout(() => {
            copyBtn.textContent = copy[currentLang].copyBtn;
          }, 1800);
        } catch {}
      });
    }
  });
})();
