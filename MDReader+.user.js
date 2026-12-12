// ==UserScript==
// @name         MDReader+
// @namespace    local.mdex.reader
// @version      0.2-beta
// @author       PS2Comrade
// @description  Minimal reader overlay for MangaDex
// @match        *://mangadex.org/*
// @match        *://forums.mangadex.org/*
// @grant        GM_xmlhttpRequest
// @grant        GM_webRequest
// @webRequest   [{"selector":"*://forums.mangadex.org/*","action":{"cancel":false}}]
// @connect      api.mangadex.org
// @connect      *
// @run-at       document-start
// @license      Apache-2.0
// @icon         https://files.catbox.moe/x7ejem.png
// ==/UserScript==

(() => {
    'use strict';

    // Sub-frame styling when forums.mangadex.org is loaded inside the reader's mini-window
    if (location.hostname === 'forums.mangadex.org') {
        if (window.self !== window.top) {
            const subStyle = document.createElement('style');
            subStyle.textContent = `
                .p-body-inner { padding-left: 8px !important; padding-right: 8px !important; }
                .p-footer, .p-breadcrumbs--bottom { display: none !important; }
            `;
            (document.head || document.documentElement).appendChild(subStyle);
        }
        return;
    }

    // Strip X-Frame-Options / frame-ancestors CSP on forums.mangadex.org so the real site embeds in our iframe
    if (typeof GM_webRequest === 'function') {
        try {
            GM_webRequest([
                {
                    selector: { include: '*://forums.mangadex.org/*', types: ['sub_frame'] },
                    action: {
                        responseHeaders: [
                            { name: 'x-frame-options', value: '' },
                            { name: 'content-security-policy', value: '' }
                        ]
                    }
                }
            ], () => {});
        } catch (_) {}
    }

    const API_BASE = 'https://api.mangadex.org';
    const PREFS_KEY = 'mdreader_plus_prefs_v2';
    const SERIES_PREFS_KEY = 'mdreader_plus_series_prefs_v1';
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const AT_HOME_TTL_MS = 12 * 60 * 1000;

    const I18N = {
        en: {
            name: 'English',
            dir: 'ltr',
            nextPrevPage: 'Next / Prev Page',
            scrollVert: 'Scroll Vertical',
            nextPrevCh: 'Next / Prev Chapter',
            pagedStrip: 'Paged / Strip',
            spreadMode: 'Double Page',
            spreadOffset: 'Offset Spread (+1)',
            fitMode: 'Fit Mode',
            dirToggle: 'Reading Direction',
            cropBorders: 'Trim Margins',
            zenHud: 'Hide Interface',
            forumThread: 'Comments',
            forumMode: 'Comments View',
            forumWindow: 'Mini Window',
            forumTab: 'New Tab',
            openExternal: 'Open in Tab ↗',
            settings: 'Settings',
            zoom: 'Zoom',
            zoomIn: 'Zoom In',
            zoomOut: 'Zoom Out',
            zoomReset: 'Reset Zoom',
            shortcuts: 'Shortcuts',
            backTitle: 'Back to Title',
            fullscreen: 'Fullscreen',
            prevCh: 'Previous Chapter',
            nextCh: 'Next Chapter',
            pageWord: 'Page',
            loading: 'Loading...',
            emptyCh: 'No pages',
            extCh: 'External Chapter ↗',
            nextChBanner: 'Next Chapter →',
            endSeries: 'End of Available Chapters',
            groupLabel: 'Group',
            settingsTitle: 'Settings',
            langSection: 'Languages',
            uiLang: 'Interface Language',
            fallbackLangs: 'Fallback Languages',
            fallbackHint: 'Used in order when a chapter is unavailable in the current language',
            displaySection: 'Display',
            themePreset: 'Theme',
            themeAuto: 'Auto (MangaDex)',
            themeOled: 'Black',
            themeSlate: 'Dark',
            themeSepia: 'Warm',
            brightness: 'Brightness',
            contrast: 'Contrast',
            dataSaver: 'Image Quality',
            hqLabel: 'Original',
            dsLabel: 'Compressed',
            spreadGap: 'Page Gap',
            seriesMemory: 'Remember per Series',
            keybindsHeader: 'Keybinds',
            pressKey: 'Press key...',
            resetDefaults: 'Reset Defaults',
            on: 'On',
            off: 'Off'
        },
        ru: {
            name: 'Русский',
            dir: 'ltr',
            nextPrevPage: 'След. / Пред. стр.',
            scrollVert: 'Прокрутка',
            nextPrevCh: 'След. / Пред. глава',
            pagedStrip: 'Постранично / Лента',
            spreadMode: 'Разворот (2 стр.)',
            spreadOffset: 'Сдвиг разворота (+1)',
            fitMode: 'Масштаб по экрану',
            dirToggle: 'Направление чтения',
            cropBorders: 'Обрезка полей',
            zenHud: 'Скрыть интерфейс',
            forumThread: 'Комментарии',
            forumMode: 'Открытие комментариев',
            forumWindow: 'Мини-окно',
            forumTab: 'Новая вкладка',
            openExternal: 'Открыть во вкладке ↗',
            settings: 'Настройки',
            zoom: 'Масштаб',
            zoomIn: 'Приблизить',
            zoomOut: 'Отдалить',
            zoomReset: 'Сбросить масштаб',
            shortcuts: 'Клавиши',
            backTitle: 'К тайтлу',
            fullscreen: 'Полный экран',
            prevCh: 'Предыдущая глава',
            nextCh: 'Следующая глава',
            pageWord: 'Стр.',
            loading: 'Загрузка...',
            emptyCh: 'Нет страниц',
            extCh: 'Внешняя глава ↗',
            nextChBanner: 'Следующая глава →',
            endSeries: 'Доступные главы закончились',
            groupLabel: 'Команда',
            settingsTitle: 'Настройки',
            langSection: 'Языки',
            uiLang: 'Язык интерфейса',
            fallbackLangs: 'Резервные языки',
            fallbackHint: 'Используются по порядку, если глава недоступна на текущем языке',
            displaySection: 'Отображение',
            themePreset: 'Тема',
            themeAuto: 'Авто (MangaDex)',
            themeOled: 'Чёрная',
            themeSlate: 'Тёмная',
            themeSepia: 'Тёплая',
            brightness: 'Яркость',
            contrast: 'Контрастность',
            dataSaver: 'Качество изображений',
            hqLabel: 'Оригинал',
            dsLabel: 'Сжатое',
            spreadGap: 'Зазор страниц',
            seriesMemory: 'Запоминать для тайтла',
            keybindsHeader: 'Горячие клавиши',
            pressKey: 'Нажмите клавишу...',
            resetDefaults: 'Сбросить настройки',
            on: 'Вкл',
            off: 'Выкл'
        },
        pl: {
            name: 'Polski',
            dir: 'ltr',
            nextPrevPage: 'Nast. / Poprz. strona',
            scrollVert: 'Przewijanie',
            nextPrevCh: 'Nast. / Poprz. rozdział',
            pagedStrip: 'Strony / Pasek',
            spreadMode: 'Rozkładówka',
            spreadOffset: 'Przesunięcie (+1)',
            fitMode: 'Dopasowanie',
            dirToggle: 'Kierunek czytania',
            cropBorders: 'Przytnij marginesy',
            zenHud: 'Ukryj interfejs',
            forumThread: 'Komentarze',
            forumMode: 'Widok komentarzy',
            forumWindow: 'Mini-okno',
            forumTab: 'Nowa karta',
            openExternal: 'Otwórz w karcie ↗',
            settings: 'Ustawienia',
            zoom: 'Powiększenie',
            zoomIn: 'Powiększ',
            zoomOut: 'Pomniejsz',
            zoomReset: 'Resetuj powiększenie',
            shortcuts: 'Skróty',
            backTitle: 'Powrót do tytułu',
            fullscreen: 'Pełny ekran',
            prevCh: 'Poprzedni rozdział',
            nextCh: 'Następny rozdział',
            pageWord: 'Strona',
            loading: 'Ładowanie...',
            emptyCh: 'Brak stron',
            extCh: 'Rozdział zewnętrzny ↗',
            nextChBanner: 'Następny rozdział →',
            endSeries: 'Koniec dostępnych rozdziałów',
            groupLabel: 'Grupa',
            settingsTitle: 'Ustawienia',
            langSection: 'Języki',
            uiLang: 'Język interfejsu',
            fallbackLangs: 'Języki zapasowe',
            fallbackHint: 'Używane po kolei, gdy rozdział jest niedostępny w bieżącym języku',
            displaySection: 'Wyświetlanie',
            themePreset: 'Motyw',
            themeAuto: 'Auto (MangaDex)',
            themeOled: 'Czarny',
            themeSlate: 'Ciemny',
            themeSepia: 'Ciepły',
            brightness: 'Jasność',
            contrast: 'Kontrast',
            dataSaver: 'Jakość obrazu',
            hqLabel: 'Oryginał',
            dsLabel: 'Skompresowana',
            spreadGap: 'Odstęp stron',
            seriesMemory: 'Zapamiętaj dla serii',
            keybindsHeader: 'Skróty klawiszowe',
            pressKey: 'Naciśnij klawisz...',
            resetDefaults: 'Przywróć domyślne',
            on: 'Wł.',
            off: 'Wył.'
        },
        vi: {
            name: 'Tiếng Việt',
            dir: 'ltr',
            nextPrevPage: 'Trang sau / trước',
            scrollVert: 'Cuộn dọc',
            nextPrevCh: 'Chương sau / trước',
            pagedStrip: 'Từng trang / Cuộn dọc',
            spreadMode: 'Trang đôi',
            spreadOffset: 'Lệch trang đôi (+1)',
            fitMode: 'Vừa khung',
            dirToggle: 'Hướng đọc',
            cropBorders: 'Cắt viền trắng',
            zenHud: 'Ẩn giao diện',
            forumThread: 'Bình luận',
            forumMode: 'Mở bình luận',
            forumWindow: 'Cửa sổ nhỏ',
            forumTab: 'Tab mới',
            openExternal: 'Mở trong tab ↗',
            settings: 'Cài đặt',
            zoom: 'Thu phóng',
            zoomIn: 'Phóng to',
            zoomOut: 'Thu nhỏ',
            zoomReset: 'Đặt lại thu phóng',
            shortcuts: 'Phím tắt',
            backTitle: 'Về trang truyện',
            fullscreen: 'Toàn màn hình',
            prevCh: 'Chương trước',
            nextCh: 'Chương sau',
            pageWord: 'Trang',
            loading: 'Đang tải...',
            emptyCh: 'Không có trang',
            extCh: 'Chương liên kết ngoài ↗',
            nextChBanner: 'Chương tiếp theo →',
            endSeries: 'Đã hết chương hiện có',
            groupLabel: 'Nhóm dịch',
            settingsTitle: 'Cài đặt',
            langSection: 'Ngôn ngữ',
            uiLang: 'Ngôn ngữ giao diện',
            fallbackLangs: 'Ngôn ngữ dự phòng',
            fallbackHint: 'Dùng theo thứ tự khi chương không có ở ngôn ngữ hiện tại',
            displaySection: 'Hiển thị',
            themePreset: 'Giao diện',
            themeAuto: 'Tự động (MangaDex)',
            themeOled: 'Đen',
            themeSlate: 'Tối',
            themeSepia: 'Ấm',
            brightness: 'Độ sáng',
            contrast: 'Độ tương phản',
            dataSaver: 'Chất lượng ảnh',
            hqLabel: 'Gốc',
            dsLabel: 'Nén',
            spreadGap: 'Khoảng cách trang',
            seriesMemory: 'Nhớ theo từng truyện',
            keybindsHeader: 'Phím tắt',
            pressKey: 'Nhấn phím...',
            resetDefaults: 'Khôi phục mặc định',
            on: 'Bật',
            off: 'Tắt'
        },
        fr: {
            name: 'Français',
            dir: 'ltr',
            nextPrevPage: 'Page suiv. / préc.',
            scrollVert: 'Défilement',
            nextPrevCh: 'Chapitre suiv. / préc.',
            pagedStrip: 'Page / Bande verticale',
            spreadMode: 'Double page',
            spreadOffset: 'Décalage (+1)',
            fitMode: 'Ajustement',
            dirToggle: 'Sens de lecture',
            cropBorders: 'Rogner les marges',
            zenHud: 'Masquer l’interface',
            forumThread: 'Commentaires',
            forumMode: 'Affichage des commentaires',
            forumWindow: 'Mini-fenêtre',
            forumTab: 'Nouvel onglet',
            openExternal: 'Ouvrir dans un onglet ↗',
            settings: 'Paramètres',
            zoom: 'Zoom',
            zoomIn: 'Zoom avant',
            zoomOut: 'Zoom arrière',
            zoomReset: 'Réinitialiser le zoom',
            shortcuts: 'Raccourcis',
            backTitle: 'Retour à la fiche',
            fullscreen: 'Plein écran',
            prevCh: 'Chapitre précédent',
            nextCh: 'Chapitre suivant',
            pageWord: 'Page',
            loading: 'Chargement...',
            emptyCh: 'Aucune page',
            extCh: 'Chapitre externe ↗',
            nextChBanner: 'Chapitre suivant →',
            endSeries: 'Fin des chapitres disponibles',
            groupLabel: 'Team',
            settingsTitle: 'Paramètres',
            langSection: 'Langues',
            uiLang: 'Langue de l’interface',
            fallbackLangs: 'Langues de secours',
            fallbackHint: 'Utilisées dans l’ordre si un chapitre manque dans la langue actuelle',
            displaySection: 'Affichage',
            themePreset: 'Thème',
            themeAuto: 'Auto (MangaDex)',
            themeOled: 'Noir',
            themeSlate: 'Sombre',
            themeSepia: 'Chaud',
            brightness: 'Luminosité',
            contrast: 'Contraste',
            dataSaver: 'Qualité d’image',
            hqLabel: 'Originale',
            dsLabel: 'Compressée',
            spreadGap: 'Écart des pages',
            seriesMemory: 'Mémoriser par série',
            keybindsHeader: 'Raccourcis clavier',
            pressKey: 'Appuyez sur une touche...',
            resetDefaults: 'Réinitialiser',
            on: 'Oui',
            off: 'Non'
        },
        ar: {
            name: 'العربية',
            dir: 'rtl',
            nextPrevPage: 'الصفحة التالية / السابقة',
            scrollVert: 'تمرير عمودي',
            nextPrevCh: 'الفصل التالي / السابق',
            pagedStrip: 'صفحات / شريط طولي',
            spreadMode: 'صفحتان مزدوجتان',
            spreadOffset: 'إزاحة (+1)',
            fitMode: 'وضع الملاءمة',
            dirToggle: 'اتجاه القراءة',
            cropBorders: 'قص الهوامش',
            zenHud: 'إخفاء الواجهة',
            forumThread: 'التعليقات',
            forumMode: 'عرض التعليقات',
            forumWindow: 'نافذة مصغرة',
            forumTab: 'تبويب جديد',
            openExternal: 'فتح في تبويب ↗',
            settings: 'الإعدادات',
            zoom: 'التكبير',
            zoomIn: 'تكبير',
            zoomOut: 'تصغير',
            zoomReset: 'إعادة ضبط التكبير',
            shortcuts: 'الاختصارات',
            backTitle: 'العودة لصفحة العمل',
            fullscreen: 'ملء الشاشة',
            prevCh: 'الفصل السابق',
            nextCh: 'الفصل التالي',
            pageWord: 'صفحة',
            loading: 'جارٍ التحميل...',
            emptyCh: 'لا توجد صفحات',
            extCh: 'فصل خارجي ↗',
            nextChBanner: 'الفصل التالي ←',
            endSeries: 'نهاية الفصول المتاحة',
            groupLabel: 'الفريق',
            settingsTitle: 'الإعدادات',
            langSection: 'اللغات',
            uiLang: 'لغة الواجهة',
            fallbackLangs: 'اللغات البديلة',
            fallbackHint: 'تُستخدم بالترتيب عند عدم توفر الفصل باللغة الحالية',
            displaySection: 'العرض',
            themePreset: 'المظهر',
            themeAuto: 'تلقائي (MangaDex)',
            themeOled: 'أسود',
            themeSlate: 'داكن',
            themeSepia: 'دافئ',
            brightness: 'السطوع',
            contrast: 'التباين',
            dataSaver: 'جودة الصور',
            hqLabel: 'الأصلية',
            dsLabel: 'مضغوطة',
            spreadGap: 'المسافة بين الصفحتين',
            seriesMemory: 'الحفظ لكل عمل',
            keybindsHeader: 'الاختصارات',
            pressKey: 'اضغط مفتاحاً...',
            resetDefaults: 'استعادة الافتراضي',
            on: 'نعم',
            off: 'لا'
        },
        ja: {
            name: '日本語',
            dir: 'ltr',
            nextPrevPage: '次 / 前ページ',
            scrollVert: 'スクロール',
            nextPrevCh: '次 / 前話',
            pagedStrip: 'ページ / 縦読み',
            spreadMode: '見開き表示',
            spreadOffset: '見開き補正 (+1)',
            fitMode: '画面フィット',
            dirToggle: '綴じ方向',
            cropBorders: '余白トリミング',
            zenHud: 'UI非表示',
            forumThread: 'コメント',
            forumMode: 'コメント表示',
            forumWindow: 'ミニウィンドウ',
            forumTab: '新しいタブ',
            openExternal: 'タブで開く ↗',
            settings: '設定',
            zoom: 'ズーム',
            zoomIn: '拡大',
            zoomOut: '縮小',
            zoomReset: 'ズームリセット',
            shortcuts: 'ショートカット',
            backTitle: '作品ページへ戻る',
            fullscreen: '全画面表示',
            prevCh: '前の話',
            nextCh: '次の話',
            pageWord: 'ページ',
            loading: '読み込み中...',
            emptyCh: 'ページなし',
            extCh: '外部リンク話 ↗',
            nextChBanner: '次の話へ →',
            endSeries: '最新話まで読み終わりました',
            groupLabel: 'グループ',
            settingsTitle: '設定',
            langSection: '言語',
            uiLang: '表示言語',
            fallbackLangs: '代替言語',
            fallbackHint: '現在の言語に話がない場合、指定順に使用します',
            displaySection: '表示',
            themePreset: 'テーマ',
            themeAuto: '自動 (MangaDex)',
            themeOled: 'ブラック',
            themeSlate: 'ダーク',
            themeSepia: 'ウォーム',
            brightness: '明るさ',
            contrast: 'コントラスト',
            dataSaver: '画質',
            hqLabel: 'オリジナル',
            dsLabel: '軽量',
            spreadGap: '見開き間隔',
            seriesMemory: '作品ごとに設定を記憶',
            keybindsHeader: 'キー割り当て',
            pressKey: 'キーを押してください...',
            resetDefaults: '初期設定に戻す',
            on: 'オン',
            off: 'オフ'
        },
        ko: {
            name: '한국어',
            dir: 'ltr',
            nextPrevPage: '다음 / 이전 페이지',
            scrollVert: '스크롤',
            nextPrevCh: '다음 / 이전 화',
            pagedStrip: '페이지 / 세로 스크롤',
            spreadMode: '두 페이지 보기',
            spreadOffset: '두 페이지 보정 (+1)',
            fitMode: '화면 맞춤',
            dirToggle: '읽기 방향',
            cropBorders: '여백 자르기',
            zenHud: '인터페이스 숨기기',
            forumThread: '댓글',
            forumMode: '댓글 보기 방식',
            forumWindow: '미니 창',
            forumTab: '새 탭',
            openExternal: '새 탭에서 열기 ↗',
            settings: '설정',
            zoom: '확대/축소',
            zoomIn: '확대',
            zoomOut: '축소',
            zoomReset: '배율 초기화',
            shortcuts: '단축키',
            backTitle: '작품 페이지로',
            fullscreen: '전체 화면',
            prevCh: '이전 화',
            nextCh: '다음 화',
            pageWord: '페이지',
            loading: '불러오는 중...',
            emptyCh: '페이지 없음',
            extCh: '외부 링크 회차 ↗',
            nextChBanner: '다음 화 →',
            endSeries: '마지막 회차입니다',
            groupLabel: '그룹',
            settingsTitle: '설정',
            langSection: '언어',
            uiLang: '인터페이스 언어',
            fallbackLangs: '대체 언어',
            fallbackHint: '현재 언어에 회차가 없을 때 순서대로 불러옵니다',
            displaySection: '화면',
            themePreset: '테마',
            themeAuto: '자동 (MangaDex)',
            themeOled: '블랙',
            themeSlate: '다크',
            themeSepia: '웜',
            brightness: '밝기',
            contrast: '대비',
            dataSaver: '이미지 화질',
            hqLabel: '원본',
            dsLabel: '압축',
            spreadGap: '양면 간격',
            seriesMemory: '작품별 설정 기억',
            keybindsHeader: '단축키',
            pressKey: '키를 누르세요...',
            resetDefaults: '기본값으로 초기화',
            on: '켜짐',
            off: '꺼짐'
        },
        zh: {
            name: '简体中文',
            dir: 'ltr',
            nextPrevPage: '下一页 / 上一页',
            scrollVert: '滚动',
            nextPrevCh: '下一话 / 上一话',
            pagedStrip: '翻页 / 长条',
            spreadMode: '双页模式',
            spreadOffset: '双页偏移 (+1)',
            fitMode: '画面适应',
            dirToggle: '阅读方向',
            cropBorders: '裁剪白边',
            zenHud: '隐藏界面',
            forumThread: '评论',
            forumMode: '评论打开方式',
            forumWindow: '迷你窗口',
            forumTab: '新标签页',
            openExternal: '在新标签页打开 ↗',
            settings: '设置',
            zoom: '缩放',
            zoomIn: '放大',
            zoomOut: '缩小',
            zoomReset: '重置缩放',
            shortcuts: '快捷键',
            backTitle: '返回作品主页',
            fullscreen: '全屏',
            prevCh: '上一话',
            nextCh: '下一话',
            pageWord: '页',
            loading: '加载中...',
            emptyCh: '无页面',
            extCh: '外部链接章节 ↗',
            nextChBanner: '下一话 →',
            endSeries: '已到最新可用章节',
            groupLabel: '汉化组',
            settingsTitle: '设置',
            langSection: '语言',
            uiLang: '界面语言',
            fallbackLangs: '备用语言',
            fallbackHint: '当前语言缺少章节时按顺序回退',
            displaySection: '显示',
            themePreset: '主题',
            themeAuto: '自动 (MangaDex)',
            themeOled: '纯黑',
            themeSlate: '深色',
            themeSepia: '暖色',
            brightness: '亮度',
            contrast: '对比度',
            dataSaver: '图片画质',
            hqLabel: '原图',
            dsLabel: '压缩',
            spreadGap: '双页间距',
            seriesMemory: '按作品记忆设置',
            keybindsHeader: '快捷键',
            pressKey: '请按键...',
            resetDefaults: '恢复默认',
            on: '开',
            off: '关'
        },
        es: {
            name: 'Español',
            dir: 'ltr',
            nextPrevPage: 'Página sig. / ant.',
            scrollVert: 'Desplazar',
            nextPrevCh: 'Capítulo sig. / ant.',
            pagedStrip: 'Paginado / Cascada',
            spreadMode: 'Doble página',
            spreadOffset: 'Desfase (+1)',
            fitMode: 'Ajuste',
            dirToggle: 'Dirección de lectura',
            cropBorders: 'Recortar márgenes',
            zenHud: 'Ocultar interfaz',
            forumThread: 'Comentarios',
            forumMode: 'Vista de comentarios',
            forumWindow: 'Mini ventana',
            forumTab: 'Nueva pestaña',
            openExternal: 'Abrir en pestaña ↗',
            settings: 'Ajustes',
            zoom: 'Zoom',
            zoomIn: 'Acercar',
            zoomOut: 'Alejar',
            zoomReset: 'Restablecer zoom',
            shortcuts: 'Atajos',
            backTitle: 'Volver a la serie',
            fullscreen: 'Pantalla completa',
            prevCh: 'Capítulo anterior',
            nextCh: 'Capítulo siguiente',
            pageWord: 'Página',
            loading: 'Cargando...',
            emptyCh: 'Sin páginas',
            extCh: 'Capítulo externo ↗',
            nextChBanner: 'Siguiente capítulo →',
            endSeries: 'Fin de los capítulos disponibles',
            groupLabel: 'Grupo',
            settingsTitle: 'Ajustes',
            langSection: 'Idiomas',
            uiLang: 'Idioma de la interfaz',
            fallbackLangs: 'Idiomas alternativos',
            fallbackHint: 'Se usan en orden si falta un capítulo en el idioma actual',
            displaySection: 'Pantalla',
            themePreset: 'Tema',
            themeAuto: 'Auto (MangaDex)',
            themeOled: 'Negro',
            themeSlate: 'Oscuro',
            themeSepia: 'Cálido',
            brightness: 'Brillo',
            contrast: 'Contraste',
            dataSaver: 'Calidad de imagen',
            hqLabel: 'Original',
            dsLabel: 'Comprimida',
            spreadGap: 'Separación',
            seriesMemory: 'Recordar por serie',
            keybindsHeader: 'Atajos',
            pressKey: 'Pulsa una tecla...',
            resetDefaults: 'Restablecer',
            on: 'Sí',
            off: 'No'
        },
        'pt-br': {
            name: 'Português',
            dir: 'ltr',
            nextPrevPage: 'Pág. próx. / ant.',
            scrollVert: 'Rolar',
            nextPrevCh: 'Cap. próx. / ant.',
            pagedStrip: 'Página / Tira',
            spreadMode: 'Página dupla',
            spreadOffset: 'Deslocar (+1)',
            fitMode: 'Ajuste',
            dirToggle: 'Direção de leitura',
            cropBorders: 'Cortar margens',
            zenHud: 'Ocultar interface',
            forumThread: 'Comentários',
            forumMode: 'Abrir comentários',
            forumWindow: 'Mini janela',
            forumTab: 'Nova aba',
            openExternal: 'Abrir na aba ↗',
            settings: 'Configurações',
            zoom: 'Zoom',
            zoomIn: 'Aumentar zoom',
            zoomOut: 'Diminuir zoom',
            zoomReset: 'Redefinir zoom',
            shortcuts: 'Atalhos',
            backTitle: 'Voltar para a obra',
            fullscreen: 'Tela cheia',
            prevCh: 'Capítulo anterior',
            nextCh: 'Próximo capítulo',
            pageWord: 'Página',
            loading: 'Carregando...',
            emptyCh: 'Sem páginas',
            extCh: 'Capítulo externo ↗',
            nextChBanner: 'Próximo capítulo →',
            endSeries: 'Fim dos capítulos disponíveis',
            groupLabel: 'Scan',
            settingsTitle: 'Configurações',
            langSection: 'Idiomas',
            uiLang: 'Idioma da interface',
            fallbackLangs: 'Idiomas alternativos',
            fallbackHint: 'Usados em ordem se faltar capítulo no idioma atual',
            displaySection: 'Exibição',
            themePreset: 'Tema',
            themeAuto: 'Auto (MangaDex)',
            themeOled: 'Preto',
            themeSlate: 'Escuro',
            themeSepia: 'Quente',
            brightness: 'Brilho',
            contrast: 'Contraste',
            dataSaver: 'Qualidade da imagem',
            hqLabel: 'Original',
            dsLabel: 'Comprimida',
            spreadGap: 'Espaçamento',
            seriesMemory: 'Salvar por obra',
            keybindsHeader: 'Atalhos',
            pressKey: 'Pressione uma tecla...',
            resetDefaults: 'Restaurar',
            on: 'Sim',
            off: 'Não'
        },
        id: {
            name: 'Bahasa Indonesia',
            dir: 'ltr',
            nextPrevPage: 'Hal. berikut / sebelum',
            scrollVert: 'Gulir',
            nextPrevCh: 'Bab berikut / sebelum',
            pagedStrip: 'Halaman / Gulir',
            spreadMode: 'Halaman Ganda',
            spreadOffset: 'Geser (+1)',
            fitMode: 'Pas Layar',
            dirToggle: 'Arah Baca',
            cropBorders: 'Potong Margin',
            zenHud: 'Sembunyikan UI',
            forumThread: 'Komentar',
            forumMode: 'Tampilan Komentar',
            forumWindow: 'Jendela Mini',
            forumTab: 'Tab Baru',
            openExternal: 'Buka di Tab ↗',
            settings: 'Pengaturan',
            zoom: 'Perbesar',
            zoomIn: 'Perbesar',
            zoomOut: 'Perkecil',
            zoomReset: 'Atur ulang zoom',
            shortcuts: 'Pintasan',
            backTitle: 'Kembali ke Judul',
            fullscreen: 'Layar Penuh',
            prevCh: 'Bab Sebelumnya',
            nextCh: 'Bab Berikutnya',
            pageWord: 'Halaman',
            loading: 'Memuat...',
            emptyCh: 'Tidak ada halaman',
            extCh: 'Bab Eksternal ↗',
            nextChBanner: 'Bab Berikutnya →',
            endSeries: 'Akhir dari Bab yang Tersedia',
            groupLabel: 'Grup',
            settingsTitle: 'Pengaturan',
            langSection: 'Bahasa',
            uiLang: 'Bahasa Antarmuka',
            fallbackLangs: 'Bahasa Cadangan',
            fallbackHint: 'Digunakan berurutan jika bab tidak tersedia di bahasa saat ini',
            displaySection: 'Tampilan',
            themePreset: 'Tema',
            themeAuto: 'Otomatis (MangaDex)',
            themeOled: 'Hitam',
            themeSlate: 'Gelap',
            themeSepia: 'Hangat',
            brightness: 'Kecerahan',
            contrast: 'Kontras',
            dataSaver: 'Kualitas Gambar',
            hqLabel: 'Asli',
            dsLabel: 'Terkompresi',
            spreadGap: 'Jarak Halaman',
            seriesMemory: 'Ingat per Seri',
            keybindsHeader: 'Pintasan',
            pressKey: 'Tekan tombol...',
            resetDefaults: 'Atur Ulang',
            on: 'Aktif',
            off: 'Mati'
        }
    };

    const DEFAULT_BINDS = {
        mode: 'm',
        spread: 's',
        fit: 'f',
        rtl: 'r',
        crop: 'c',
        zen: 'h',
        forum: 't',
        settings: 'o',
        prevCh: '[',
        nextCh: ']',
        prevPage: 'ArrowLeft',
        nextPage: 'ArrowRight'
    };

    const defaultPrefs = {
        mode: 'paged',          // 'paged' | 'strip'
        spread: false,          // 2-page spread (paged mode only)
        spreadOffset: false,    // shifts spread pairing by +1 page
        spreadGap: 0,           // px gap between paired pages
        fit: 'height',          // 'height' | 'width' | 'original'
        rtl: false,             // false = LTR, true = RTL
        zoom: 1,                // 0.5x to 3.0x
        uiLang: 'en',
        fallbackLangs: 'en, ja, fr, ru',
        theme: 'auto',          // 'auto' | 'oled' | 'slate' | 'sepia'
        forumInReader: true,    // true = open mini forum website inside reader, false = new tab
        brightness: 100,        // 50 to 130 (%)
        contrast: 100,          // 70 to 130 (%)
        dataSaver: false,       // false = original, true = compressed
        cropBorders: false,     // trim uniform margins
        seriesMemory: true,     // remember per-manga layout overrides
        binds: Object.assign({}, DEFAULT_BINDS)
    };

    const PREFS = Object.assign({}, defaultPrefs, (() => {
        try {
            const parsed = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
            parsed.binds = Object.assign({}, DEFAULT_BINDS, parsed.binds || {});
            return parsed;
        } catch {
            return {};
        }
    })());

    const SERIES_PREFS = (() => {
        try { return JSON.parse(localStorage.getItem(SERIES_PREFS_KEY) || '{}'); }
        catch { return {}; }
    })();

    function t(key) {
        const dict = I18N[PREFS.uiLang] || I18N.en;
        return dict[key] || I18N.en[key] || key;
    }

    function savePrefs() {
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(PREFS)); } catch {}
        if (PREFS.seriesMemory && STATE.mangaId) {
            SERIES_PREFS[STATE.mangaId] = {
                mode: PREFS.mode,
                spread: PREFS.spread,
                spreadOffset: PREFS.spreadOffset,
                fit: PREFS.fit,
                rtl: PREFS.rtl,
                cropBorders: PREFS.cropBorders
            };
            try { localStorage.setItem(SERIES_PREFS_KEY, JSON.stringify(SERIES_PREFS)); } catch {}
        }
    }

    function applySeriesOverrides(mangaId) {
        if (!PREFS.seriesMemory || !mangaId || !SERIES_PREFS[mangaId]) return;
        const ov = SERIES_PREFS[mangaId];
        if (ov.mode) PREFS.mode = ov.mode;
        if (typeof ov.spread === 'boolean') PREFS.spread = ov.spread;
        if (typeof ov.spreadOffset === 'boolean') PREFS.spreadOffset = ov.spreadOffset;
        if (ov.fit) PREFS.fit = ov.fit;
        if (typeof ov.rtl === 'boolean') PREFS.rtl = ov.rtl;
        if (typeof ov.cropBorders === 'boolean') PREFS.cropBorders = ov.cropBorders;
    }

    const STATE = {
        activeChapterId: null,
        mangaId: null,
        chapterNum: null,
        chapterTitle: null,
        groupName: null,
        lang: 'en',
        prevChapterId: null,
        nextChapterId: null,
        pages: [],
        chapterHash: null,
        atHomeFetchedAt: 0,
        atHomeRefreshPromise: null,
        dims: new Map(),           // page index -> { w, h }
        cropInsets: new Map(),     // page index -> { top, right, bottom, left } (%)
        imgPool: new Map(),        // page index -> <img> element
        stripEls: [],              // cached strip elements for scroll tracking
        blobUrls: new Set(),       // object URLs to revoke on cleanup
        preloadAbort: false,
        feedCache: new Map(),
        feedItems: [],             // deduplicated chapters for switcher
        allUploadsByCh: new Map(), // chKey -> uploads array
        nextChapterPrefetch: null,
        markedReadSet: new Set(),
        forumThreadId: null,
        forumReplies: null,
        forumOpen: false,
        forumLoadedUrl: null,
        currentPage: 0,
        lastRenderedPage: -1,
        hudTimer: null,
        helpOpen: false,
        settingsOpen: false,
        chMenuOpen: false,
        zenMode: false,
        rebindingAction: null,
        scrubbing: false,
        scrollTicking: false,
        themeObserver: null
    };

    const CSS = `
        html.clean-md-lock, html.clean-md-lock body {
            overflow: hidden !important;
            background: #232325 !important;
        }
        #clean-md-root {
            --cmd-bg: #232325;
            --cmd-surface: rgba(28, 28, 31, 0.94);
            --cmd-popover: rgba(24, 24, 27, 0.97);
            --cmd-border: rgba(255, 255, 255, 0.1);
            --cmd-text: #e4e4e7;
            --cmd-muted: #a1a1aa;
            --cmd-accent: #ff6740;
            --cmd-spread-gap: 0px;
            --cmd-img-filter: brightness(100%) contrast(100%);
            position: fixed !important;
            inset: 0 !important;
            z-index: 2147483640 !important;
            background-color: var(--cmd-bg) !important;
            color: var(--cmd-text) !important;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important;
            overflow-y: auto !important;
            overflow-x: auto !important;
            overscroll-behavior: contain !important;
            outline: none !important;
        }
        #clean-md-root.theme-oled {
            --cmd-bg: #000000;
            --cmd-surface: rgba(14, 14, 16, 0.95);
            --cmd-popover: rgba(12, 12, 14, 0.98);
            --cmd-border: rgba(255, 255, 255, 0.11);
            --cmd-text: #e4e4e7;
            --cmd-muted: #a1a1aa;
        }
        #clean-md-root.theme-slate {
            --cmd-bg: #232325;
            --cmd-surface: rgba(28, 28, 31, 0.94);
            --cmd-popover: rgba(24, 24, 27, 0.97);
            --cmd-border: rgba(255, 255, 255, 0.1);
            --cmd-text: #e4e4e7;
            --cmd-muted: #a1a1aa;
        }
        #clean-md-root.theme-sepia {
            --cmd-bg: #1e1b17;
            --cmd-surface: rgba(36, 31, 25, 0.95);
            --cmd-popover: rgba(32, 27, 22, 0.98);
            --cmd-border: rgba(239, 229, 213, 0.12);
            --cmd-text: #efe5d5;
            --cmd-muted: #b8aa96;
        }
        #clean-md-root.zen-mode .cmd-chrome,
        #clean-md-root.zen-mode #cmd-read-bar-wrap,
        #clean-md-root.zen-mode #cmd-help-card,
        #clean-md-root.zen-mode #cmd-settings-card,
        #clean-md-root.zen-mode #cmd-ch-dropdown,
        #clean-md-root.zen-mode #cmd-forum-modal {
            display: none !important;
        }

        /* preload bar along the top */
        #clean-md-progress {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            height: 2px !important;
            width: 0%;
            background: var(--cmd-accent) !important;
            z-index: 2147483647 !important;
            opacity: 0.9;
            transition: width 200ms ease, opacity 300ms ease !important;
            pointer-events: none !important;
        }

        /* main reader stage */
        #clean-md-stage {
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            min-height: 100vh !important;
            padding: 16px 0 64px !important;
            gap: 6px !important;
            transform-origin: top center !important;
        }
        #clean-md-stage.paged-mode {
            position: relative !important;
            flex-direction: row !important;
            justify-content: center !important;
            align-items: center !important;
            padding: 0 !important;
            min-height: 100vh !important;
            width: max-content !important;
            min-width: 100% !important;
            overflow: hidden !important;
        }
        #clean-md-stage.paged-mode.fit-height:not(.zoomed) {
            height: 100vh !important;
        }
        #clean-md-stage.paged-mode.fit-height.zoomed,
        #clean-md-stage.paged-mode.fit-width,
        #clean-md-stage.paged-mode.fit-original {
            align-items: flex-start !important;
            height: auto !important;
            overflow: visible !important;
        }

        /* dual-layer slide wrapper for page turn transitions */
        .clean-md-slide {
            display: flex !important;
            flex-direction: row !important;
            justify-content: center !important;
            align-items: center !important;
            gap: var(--cmd-spread-gap, 0px) !important;
            will-change: transform, opacity;
        }
        .clean-md-slide.rtl {
            flex-direction: row-reverse !important;
        }
        .clean-md-slide.outgoing {
            position: fixed !important;
            inset: 0 !important;
            pointer-events: none !important;
            z-index: 1 !important;
        }
        .clean-md-slide.incoming {
            position: relative !important;
            z-index: 2 !important;
        }

        @keyframes cmdSlideInNext {
            from { opacity: 0; transform: translate3d(44px, 0, 0) scale(0.985); }
            to   { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
        }
        @keyframes cmdSlideOutNext {
            from { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
            to   { opacity: 0; transform: translate3d(-44px, 0, 0) scale(0.985); }
        }
        @keyframes cmdSlideInPrev {
            from { opacity: 0; transform: translate3d(-44px, 0, 0) scale(0.985); }
            to   { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
        }
        @keyframes cmdSlideOutPrev {
            from { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
            to   { opacity: 0; transform: translate3d(44px, 0, 0) scale(0.985); }
        }

        .anim-in-next  { animation: cmdSlideInNext 240ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .anim-out-next { animation: cmdSlideOutNext 220ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .anim-in-prev  { animation: cmdSlideInPrev 240ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .anim-out-prev { animation: cmdSlideOutPrev 220ms cubic-bezier(0.22, 1, 0.36, 1) both; }

        /* page images */
        #clean-md-root .clean-md-page {
            display: block !important;
            user-select: none !important;
            -webkit-user-drag: none !important;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.45) !important;
            filter: var(--cmd-img-filter) !important;
        }
        #clean-md-root .clean-md-slide.is-pair .clean-md-page {
            box-shadow: none !important;
        }
        #clean-md-root .clean-md-slide.is-pair {
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5) !important;
        }
        .clean-md-page.strip-fade {
            opacity: 0;
            transform: translate3d(0, 10px, 0);
            transition: opacity 220ms ease-out, transform 220ms ease-out;
        }
        .clean-md-page.strip-fade.loaded {
            opacity: 1 !important;
            transform: translate3d(0, 0, 0) !important;
        }

        /* strip mode fit rules */
        #clean-md-stage:not(.paged-mode).fit-width .clean-md-page {
            width: calc(min(94vw, 920px) * var(--cmd-zoom, 1)) !important;
            height: auto !important;
        }
        #clean-md-stage:not(.paged-mode).fit-height .clean-md-page {
            height: calc(96vh * var(--cmd-zoom, 1)) !important;
            width: auto !important;
            max-width: none !important;
        }
        #clean-md-stage:not(.paged-mode).fit-original .clean-md-page[data-nat-w] {
            width: calc(var(--cmd-nat-w) * var(--cmd-zoom, 1)) !important;
            height: auto !important;
        }
        #clean-md-stage:not(.paged-mode).fit-original .clean-md-page:not([data-nat-w]) {
            width: auto !important;
            height: auto !important;
            transform: scale(var(--cmd-zoom, 1)) !important;
            transform-origin: top center !important;
        }

        /* single-page mode fit rules */
        #clean-md-stage.paged-mode.fit-height .clean-md-slide:not(.is-pair) .clean-md-page {
            max-height: calc(100vh * var(--cmd-zoom, 1)) !important;
            max-width: calc(100vw * var(--cmd-zoom, 1)) !important;
            width: auto !important;
            height: auto !important;
            object-fit: contain !important;
        }
        #clean-md-stage.paged-mode.fit-width .clean-md-slide:not(.is-pair) .clean-md-page {
            width: calc(min(94vw, 1040px) * var(--cmd-zoom, 1)) !important;
            height: auto !important;
            max-height: none !important;
        }
        #clean-md-stage.paged-mode.fit-original .clean-md-slide:not(.is-pair) .clean-md-page[data-nat-w] {
            width: calc(var(--cmd-nat-w) * var(--cmd-zoom, 1)) !important;
            height: auto !important;
            max-width: none !important;
            max-height: none !important;
        }
        #clean-md-stage.paged-mode.fit-original .clean-md-slide:not(.is-pair) .clean-md-page:not([data-nat-w]) {
            width: auto !important;
            height: auto !important;
            max-width: none !important;
            max-height: none !important;
            transform: scale(var(--cmd-zoom, 1)) !important;
            transform-origin: top center !important;
        }

        /* 2-page spread sizing */
        #clean-md-stage.paged-mode .clean-md-slide.is-pair .clean-md-page {
            max-width: calc(49.8vw * var(--cmd-zoom, 1)) !important;
            max-height: calc(100vh * var(--cmd-zoom, 1)) !important;
            width: auto !important;
            height: auto !important;
            object-fit: contain !important;
        }

        /* end-of-chapter strip button */
        #cmd-strip-footer {
            margin: 24px 0 12px !important;
            padding: 14px 22px !important;
            background: var(--cmd-surface) !important;
            border: 1px solid var(--cmd-border) !important;
            border-radius: 8px !important;
            color: var(--cmd-text) !important;
            font-size: 12.5px !important;
            cursor: pointer !important;
            display: flex !important;
            align-items: center !important;
            gap: 10px !important;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35) !important;
            transition: border-color 150ms ease, transform 150ms ease !important;
        }
        #cmd-strip-footer:hover:not(.disabled) {
            border-color: var(--cmd-accent) !important;
            transform: translateY(-1px) !important;
        }
        #cmd-strip-footer.disabled {
            opacity: 0.5 !important;
            cursor: default !important;
        }

        /* floating HUD chrome */
        .cmd-chrome {
            opacity: 0.35;
            transition: opacity 180ms ease;
        }
        #clean-md-root.hud-active .cmd-chrome,
        .cmd-chrome:hover,
        .cmd-chrome:focus-within {
            opacity: 1 !important;
        }

        /* top-right chapter pill */
        #cmd-top-pill {
            position: fixed !important;
            top: 14px !important;
            right: 16px !important;
            z-index: 2147483645 !important;
            background: var(--cmd-surface) !important;
            backdrop-filter: blur(10px) !important;
            border: 1px solid var(--cmd-border) !important;
            border-radius: 6px !important;
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35) !important;
            display: flex !important;
            align-items: center !important;
            padding: 4px 6px !important;
            gap: 6px !important;
            font-size: 11.5px !important;
            color: var(--cmd-text) !important;
        }
        .cmd-nav-arrow {
            background: transparent !important;
            border: none !important;
            color: var(--cmd-muted) !important;
            cursor: pointer !important;
            padding: 3px 6px !important;
            border-radius: 4px !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
        }
        .cmd-nav-arrow:hover:not(:disabled) {
            color: var(--cmd-text) !important;
            background: rgba(128, 128, 128, 0.14) !important;
        }
        .cmd-nav-arrow:disabled {
            opacity: 0.28 !important;
            cursor: not-allowed !important;
        }
        #cmd-ch-label {
            font-variant-numeric: tabular-nums !important;
            letter-spacing: 0.02em !important;
            padding: 2px 6px !important;
            border-radius: 4px !important;
            white-space: nowrap !important;
            cursor: pointer !important;
            color: var(--cmd-text) !important;
            transition: background 120ms ease !important;
        }
        #cmd-ch-label:hover {
            background: rgba(128, 128, 128, 0.14) !important;
        }
        .cmd-ext-link {
            color: var(--cmd-accent) !important;
            text-decoration: underline !important;
            font-weight: 600 !important;
        }

        /* chapter & group dropdown */
        #cmd-ch-dropdown {
            position: fixed !important;
            top: 56px !important;
            right: 62px !important;
            z-index: 2147483647 !important;
            width: 300px !important;
            max-height: 62vh !important;
            overflow-y: auto !important;
            background: var(--cmd-popover) !important;
            backdrop-filter: blur(14px) !important;
            border: 1px solid var(--cmd-border) !important;
            border-radius: 8px !important;
            padding: 6px !important;
            box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55) !important;
            display: none !important;
            flex-direction: column !important;
            gap: 3px !important;
            font-size: 11.5px !important;
        }
        #cmd-ch-dropdown.open {
            display: flex !important;
        }
        .cmd-ch-item {
            display: flex !important;
            flex-direction: column !important;
            gap: 3px !important;
            padding: 6px 8px !important;
            border-radius: 5px !important;
            cursor: pointer !important;
            color: var(--cmd-text) !important;
            border: 1px solid transparent !important;
        }
        .cmd-ch-item:hover {
            background: rgba(128, 128, 128, 0.12) !important;
        }
        .cmd-ch-item.active {
            background: color-mix(in srgb, var(--cmd-accent) 16%, transparent) !important;
            border-color: color-mix(in srgb, var(--cmd-accent) 42%, transparent) !important;
        }
        .cmd-ch-item-top {
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
            gap: 8px !important;
        }
        .cmd-ch-groups {
            display: flex !important;
            flex-wrap: wrap !important;
            gap: 4px !important;
        }
        .cmd-group-chip {
            font-size: 10px !important;
            padding: 1px 6px !important;
            border-radius: 4px !important;
            background: rgba(128, 128, 128, 0.14) !important;
            color: var(--cmd-muted) !important;
            border: 1px solid transparent !important;
        }
        .cmd-group-chip.active {
            color: var(--cmd-text) !important;
            border-color: var(--cmd-accent) !important;
            background: color-mix(in srgb, var(--cmd-accent) 22%, transparent) !important;
        }

        /* right-side icon dock */
        #cmd-side-dock {
            position: fixed !important;
            top: 56px !important;
            right: 16px !important;
            z-index: 2147483645 !important;
            background: var(--cmd-surface) !important;
            backdrop-filter: blur(10px) !important;
            border: 1px solid var(--cmd-border) !important;
            border-radius: 6px !important;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4) !important;
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            padding: 6px 4px !important;
            gap: 4px !important;
        }
        .cmd-dock-btn {
            width: 30px !important;
            height: 30px !important;
            background: transparent !important;
            border: none !important;
            border-radius: 5px !important;
            color: var(--cmd-muted) !important;
            cursor: pointer !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            position: relative !important;
            transition: background 120ms ease, color 120ms ease !important;
        }
        .cmd-dock-btn:hover {
            background: rgba(128, 128, 128, 0.15) !important;
            color: var(--cmd-text) !important;
        }
        .cmd-dock-btn.active {
            background: rgba(128, 128, 128, 0.22) !important;
            color: var(--cmd-text) !important;
        }
        .cmd-dock-btn:disabled {
            opacity: 0.28 !important;
            cursor: not-allowed !important;
        }
        .cmd-dock-badge {
            position: absolute !important;
            top: 2px !important;
            right: 2px !important;
            background: var(--cmd-accent) !important;
            color: #ffffff !important;
            font-size: 8.5px !important;
            font-weight: 700 !important;
            line-height: 1 !important;
            padding: 1px 3px !important;
            border-radius: 4px !important;
            pointer-events: none !important;
        }
        .cmd-dock-sep {
            width: 18px !important;
            height: 1px !important;
            background: var(--cmd-border) !important;
            margin: 2px 0 !important;
        }

        /* bottom-right zoom pill */
        #cmd-zoom-pill {
            position: fixed !important;
            bottom: 22px !important;
            right: 16px !important;
            z-index: 2147483645 !important;
            background: var(--cmd-surface) !important;
            backdrop-filter: blur(10px) !important;
            border: 1px solid var(--cmd-border) !important;
            border-radius: 6px !important;
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35) !important;
            display: flex !important;
            align-items: center !important;
            padding: 4px 6px !important;
            gap: 8px !important;
            font-size: 11.5px !important;
            color: var(--cmd-text) !important;
        }
        #cmd-zoom-val {
            min-width: 32px !important;
            text-align: center !important;
            font-variant-numeric: tabular-nums !important;
            cursor: pointer !important;
        }

        /* bottom progress bar */
        #cmd-read-bar-wrap {
            position: fixed !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            height: 16px !important;
            z-index: 2147483646 !important;
            display: block !important;
            cursor: pointer !important;
            opacity: 0.78;
            transition: opacity 160ms ease !important;
        }
        #clean-md-root.hud-active #cmd-read-bar-wrap,
        #cmd-read-bar-wrap:hover {
            opacity: 1 !important;
        }
        #cmd-read-bar-track {
            position: absolute !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            height: 4px !important;
            background: rgba(128, 128, 128, 0.25) !important;
            overflow: hidden !important;
            transition: height 140ms cubic-bezier(0.22, 1, 0.36, 1) !important;
        }
        #cmd-read-bar-wrap:hover #cmd-read-bar-track {
            height: 8px !important;
        }
        #cmd-read-bar-fill {
            position: absolute !important;
            top: 0 !important;
            bottom: 0 !important;
            left: 0;
            right: auto;
            width: 0%;
            background: var(--cmd-accent) !important;
            transition: width 180ms cubic-bezier(0.22, 1, 0.36, 1) !important;
        }
        #cmd-read-bar-wrap.rtl #cmd-read-bar-fill {
            left: auto !important;
            right: 0 !important;
        }
        #cmd-read-ticks {
            position: absolute !important;
            inset: 0 !important;
            display: flex !important;
            pointer-events: none !important;
        }
        .cmd-read-tick {
            flex: 1 1 0% !important;
            border-right: 1px solid rgba(35, 35, 37, 0.5) !important;
        }
        .cmd-read-tick:last-child {
            border-right: none !important;
        }
        #cmd-read-tooltip {
            position: fixed !important;
            bottom: 16px !important;
            transform: translateX(-50%) !important;
            background: var(--cmd-popover) !important;
            border: 1px solid var(--cmd-border) !important;
            color: var(--cmd-text) !important;
            padding: 3px 8px !important;
            border-radius: 5px !important;
            font-size: 11px !important;
            pointer-events: none !important;
            opacity: 0;
            transition: opacity 100ms ease !important;
            white-space: nowrap !important;
            z-index: 2147483647 !important;
        }
        #cmd-read-bar-wrap:hover #cmd-read-tooltip {
            opacity: 1 !important;
        }

        /* shortcuts & settings popovers */
        .cmd-popover-card {
            position: fixed !important;
            top: 56px !important;
            right: 62px !important;
            z-index: 2147483647 !important;
            background: var(--cmd-popover) !important;
            backdrop-filter: blur(14px) !important;
            border: 1px solid var(--cmd-border) !important;
            border-radius: 8px !important;
            padding: 12px 14px !important;
            font-size: 11.5px !important;
            color: var(--cmd-text) !important;
            box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55) !important;
            display: none !important;
            flex-direction: column !important;
            gap: 7px !important;
            max-height: 78vh !important;
            overflow-y: auto !important;
        }
        .cmd-popover-card.open {
            display: flex !important;
        }
        #cmd-help-card {
            min-width: 244px !important;
        }
        #cmd-settings-card {
            width: 316px !important;
        }

        /* embedded forums mini-browser window */
        #cmd-forum-modal {
            position: fixed !important;
            top: 56px !important;
            right: 62px !important;
            z-index: 2147483647 !important;
            width: min(560px, calc(100vw - 84px)) !important;
            height: min(76vh, 720px) !important;
            background: var(--cmd-popover) !important;
            backdrop-filter: blur(16px) !important;
            border: 1px solid var(--cmd-border) !important;
            border-radius: 8px !important;
            box-shadow: 0 18px 44px rgba(0, 0, 0, 0.65) !important;
            display: none !important;
            flex-direction: column !important;
            overflow: hidden !important;
            color: var(--cmd-text) !important;
            font-size: 12px !important;
            resize: both !important;
            min-width: 320px !important;
            min-height: 280px !important;
        }
        #cmd-forum-modal.open {
            display: flex !important;
        }
        .cmd-forum-header {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            padding: 8px 12px !important;
            border-bottom: 1px solid var(--cmd-border) !important;
            background: rgba(128, 128, 128, 0.08) !important;
            gap: 8px !important;
            flex-shrink: 0 !important;
        }
        .cmd-forum-header-actions {
            display: flex !important;
            align-items: center !important;
            gap: 8px !important;
        }
        .cmd-forum-ext {
            color: var(--cmd-accent) !important;
            text-decoration: none !important;
            font-size: 11px !important;
            padding: 2px 6px !important;
            border-radius: 4px !important;
            border: 1px solid color-mix(in srgb, var(--cmd-accent) 40%, transparent) !important;
        }
        .cmd-forum-ext:hover {
            background: color-mix(in srgb, var(--cmd-accent) 16%, transparent) !important;
        }
        .cmd-forum-close {
            background: transparent !important;
            border: none !important;
            color: var(--cmd-muted) !important;
            cursor: pointer !important;
            font-size: 15px !important;
            line-height: 1 !important;
            padding: 2px 5px !important;
            border-radius: 4px !important;
        }
        .cmd-forum-close:hover {
            color: var(--cmd-text) !important;
            background: rgba(128, 128, 128, 0.16) !important;
        }
        #cmd-forum-frame {
            flex: 1 1 auto !important;
            width: 100% !important;
            height: 100% !important;
            border: none !important;
            background: #191a1c !important;
        }

        .cmd-brand-header {
            display: flex !important;
            justify-content: space-between !important;
            align-items: baseline !important;
            padding-bottom: 6px !important;
            margin-bottom: 2px !important;
            border-bottom: 1px solid var(--cmd-border) !important;
        }
        .cmd-brand-title {
            color: var(--cmd-text) !important;
            font-weight: 700 !important;
            font-size: 12.5px !important;
        }
        .cmd-brand-ver {
            color: var(--cmd-muted) !important;
            font-size: 10.5px !important;
        }
        .cmd-help-row, .cmd-set-row {
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
            gap: 12px !important;
            color: var(--cmd-muted) !important;
        }
        .cmd-set-hint {
            font-size: 10px !important;
            color: var(--cmd-muted) !important;
            opacity: 0.85 !important;
            line-height: 1.35 !important;
            margin-top: -3px !important;
        }
        .cmd-help-key, .cmd-bind-btn {
            color: var(--cmd-text) !important;
            background: rgba(128, 128, 128, 0.14) !important;
            border: 1px solid var(--cmd-border) !important;
            padding: 2px 7px !important;
            border-radius: 4px !important;
            font-family: inherit !important;
            font-size: 11px !important;
        }
        .cmd-bind-btn {
            cursor: pointer !important;
            min-width: 68px !important;
            text-align: center !important;
        }
        .cmd-bind-btn.listening {
            border-color: var(--cmd-accent) !important;
            color: var(--cmd-accent) !important;
        }
        .cmd-set-select, .cmd-set-input {
            background: rgba(128, 128, 128, 0.14) !important;
            color: var(--cmd-text) !important;
            border: 1px solid var(--cmd-border) !important;
            border-radius: 4px !important;
            padding: 3px 6px !important;
            font-family: inherit !important;
            font-size: 11px !important;
            max-width: 158px !important;
        }
        .cmd-set-select option {
            background: #1c1c1f !important;
            color: #e4e4e7 !important;
        }
        .cmd-set-range {
            width: 110px !important;
            accent-color: var(--cmd-accent) !important;
        }
        .cmd-set-toggle {
            background: rgba(128, 128, 128, 0.14) !important;
            color: var(--cmd-text) !important;
            border: 1px solid var(--cmd-border) !important;
            border-radius: 4px !important;
            padding: 2px 8px !important;
            font-family: inherit !important;
            font-size: 11px !important;
            cursor: pointer !important;
        }
        .cmd-set-toggle.on {
            background: color-mix(in srgb, var(--cmd-accent) 20%, transparent) !important;
            border-color: var(--cmd-accent) !important;
            color: var(--cmd-text) !important;
        }
        .cmd-set-section {
            margin-top: 4px !important;
            padding-top: 6px !important;
            border-top: 1px solid var(--cmd-border) !important;
            color: var(--cmd-text) !important;
            font-weight: 600 !important;
            font-size: 11px !important;
        }
        .cmd-credit-footer {
            margin-top: 4px !important;
            padding-top: 6px !important;
            border-top: 1px solid var(--cmd-border) !important;
            font-size: 10.5px !important;
            color: var(--cmd-muted) !important;
            text-align: center !important;
        }
    `;

    function injectStyles() {
        if (document.getElementById('clean-md-style')) return;
        const style = document.createElement('style');
        style.id = 'clean-md-style';
        style.textContent = CSS;
        (document.head || document.documentElement).appendChild(style);
    }

    function parseCssColor(raw) {
        if (!raw) return null;
        const val = raw.trim();
        if (!val) return null;

        const triplet = val.match(/^(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+[\d.]+)?$/);
        if (triplet) {
            return [Number(triplet[1]), Number(triplet[2]), Number(triplet[3])];
        }

        const rgbFn = val.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i);
        if (rgbFn) {
            return [Number(rgbFn[1]), Number(rgbFn[2]), Number(rgbFn[3])];
        }

        const hex = val.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (hex) {
            const h = hex[1];
            if (h.length === 3) {
                return [
                    parseInt(h[0] + h[0], 16),
                    parseInt(h[1] + h[1], 16),
                    parseInt(h[2] + h[2], 16)
                ];
            }
            return [
                parseInt(h.slice(0, 2), 16),
                parseInt(h.slice(2, 4), 16),
                parseInt(h.slice(4, 6), 16)
            ];
        }
        return null;
    }

    function syncMangaDexTheme(root) {
        if (!root) return;
        if (PREFS.theme !== 'auto') {
            root.style.removeProperty('--cmd-bg');
            root.style.removeProperty('--cmd-surface');
            root.style.removeProperty('--cmd-popover');
            root.style.removeProperty('--cmd-border');
            root.style.removeProperty('--cmd-text');
            root.style.removeProperty('--cmd-muted');
            root.style.removeProperty('--cmd-accent');
            return;
        }

        const docStyle = getComputedStyle(document.documentElement);
        const bodyStyle = document.body ? getComputedStyle(document.body) : docStyle;

        const readVar = (names) => {
            for (const n of names) {
                const parsed = parseCssColor(docStyle.getPropertyValue(n)) || parseCssColor(bodyStyle.getPropertyValue(n));
                if (parsed) return parsed;
            }
            return null;
        };

        const bgRgb = readVar(['--md-background', '--bg-color', '--background'])
            || parseCssColor(bodyStyle.backgroundColor)
            || [35, 35, 37];

        const surfRgb = readVar(['--md-background-grey', '--md-accent-base', '--surface-color'])
            || bgRgb;

        const accentRgb = readVar(['--md-primary', '--md-accent', '--primary'])
            || [255, 103, 64];

        const lum = (bgRgb[0] * 299 + bgRgb[1] * 587 + bgRgb[2] * 114) / 1000;
        const isLight = lum > 150;

        const textRgb = readVar(['--md-text-color', '--text-color'])
            || (isLight ? [24, 24, 27] : [228, 228, 231]);

        root.style.setProperty('--cmd-bg', `rgb(${bgRgb[0]}, ${bgRgb[1]}, ${bgRgb[2]})`);
        root.style.setProperty('--cmd-surface', `rgba(${surfRgb[0]}, ${surfRgb[1]}, ${surfRgb[2]}, 0.94)`);
        root.style.setProperty('--cmd-popover', `rgba(${surfRgb[0]}, ${surfRgb[1]}, ${surfRgb[2]}, 0.98)`);
        root.style.setProperty('--cmd-border', isLight ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.11)');
        root.style.setProperty('--cmd-text', `rgb(${textRgb[0]}, ${textRgb[1]}, ${textRgb[2]})`);
        root.style.setProperty('--cmd-muted', isLight ? 'rgba(24, 24, 27, 0.62)' : 'rgba(228, 228, 231, 0.62)');
        root.style.setProperty('--cmd-accent', `rgb(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]})`);
    }

    function startThemeObserver() {
        if (STATE.themeObserver) return;
        STATE.themeObserver = new MutationObserver(() => {
            if (PREFS.theme === 'auto') {
                const root = document.getElementById('clean-md-root');
                if (root) syncMangaDexTheme(root);
            }
        });
        STATE.themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class', 'style', 'data-theme']
        });
        if (document.body) {
            STATE.themeObserver.observe(document.body, {
                attributes: true,
                attributeFilter: ['class', 'style', 'data-theme']
            });
        }
    }

    function makeIcon(paths, viewBox = '0 0 24 24') {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', viewBox);
        svg.setAttribute('width', '15');
        svg.setAttribute('height', '15');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        for (const d of paths) {
            const p = document.createElementNS(SVG_NS, 'path');
            p.setAttribute('d', d);
            svg.appendChild(p);
        }
        return svg;
    }

    const SCRATCH_CANVAS = document.createElement('canvas');
    const SCRATCH_CTX = SCRATCH_CANVAS.getContext('2d', { willReadFrequently: true });

    function detectBorderInsets(img) {
        if (!SCRATCH_CTX || !img.naturalWidth || !img.naturalHeight) return null;
        const sampleW = Math.min(240, img.naturalWidth);
        const scale = sampleW / img.naturalWidth;
        const sampleH = Math.max(1, Math.round(img.naturalHeight * scale));
        SCRATCH_CANVAS.width = sampleW;
        SCRATCH_CANVAS.height = sampleH;
        try {
            SCRATCH_CTX.drawImage(img, 0, 0, sampleW, sampleH);
            const { data } = SCRATCH_CTX.getImageData(0, 0, sampleW, sampleH);

            const isUniformLine = (x0, y0, dx, dy, len) => {
                let r0 = 0, g0 = 0, b0 = 0, count = 0;
                for (let i = 0; i < len; i += 2) {
                    const idx = ((y0 + dy * i) * sampleW + (x0 + dx * i)) * 4;
                    r0 += data[idx]; g0 += data[idx + 1]; b0 += data[idx + 2];
                    count++;
                }
                if (!count) return false;
                r0 /= count; g0 /= count; b0 /= count;
                const isEdgeTone = (r0 > 238 && g0 > 238 && b0 > 238) || (r0 < 18 && g0 < 18 && b0 < 18);
                if (!isEdgeTone) return false;
                for (let i = 0; i < len; i += 2) {
                    const idx = ((y0 + dy * i) * sampleW + (x0 + dx * i)) * 4;
                    if (Math.abs(data[idx] - r0) > 14 || Math.abs(data[idx + 1] - g0) > 14 || Math.abs(data[idx + 2] - b0) > 14) {
                        return false;
                    }
                }
                return true;
            };

            const maxCropX = Math.floor(sampleW * 0.22);
            const maxCropY = Math.floor(sampleH * 0.18);
            let top = 0, bottom = 0, left = 0, right = 0;

            while (top < maxCropY && isUniformLine(0, top, 1, 0, sampleW)) top++;
            while (bottom < maxCropY && isUniformLine(0, sampleH - 1 - bottom, 1, 0, sampleW)) bottom++;
            while (left < maxCropX && isUniformLine(left, 0, 0, 1, sampleH)) left++;
            while (right < maxCropX && isUniformLine(sampleW - 1 - right, 0, 0, 1, sampleH)) right++;

            return {
                top: +(top / sampleH * 100).toFixed(2),
                bottom: +(bottom / sampleH * 100).toFixed(2),
                left: +(left / sampleW * 100).toFixed(2),
                right: +(right / sampleW * 100).toFixed(2)
            };
        } catch (_) {
            return null;
        }
    }

    function applyCropToImg(img, idx) {
        if (!PREFS.cropBorders) {
            img.style.removeProperty('clip-path');
            img.style.removeProperty('margin');
            return;
        }
        let insets = STATE.cropInsets.get(idx);
        if (!insets && img.complete && img.naturalWidth > 0) {
            insets = detectBorderInsets(img);
            if (insets) STATE.cropInsets.set(idx, insets);
        }
        if (insets && (insets.top > 0.5 || insets.bottom > 0.5 || insets.left > 0.5 || insets.right > 0.5)) {
            img.style.setProperty('clip-path', `inset(${insets.top}% ${insets.right}% ${insets.bottom}% ${insets.left}%)`, 'important');
        }
    }

    function maybeDownscaleSharp(img) {
        if (!PREFS.dataSaver || !SCRATCH_CTX || !img.naturalWidth || img.dataset.downscaled) return;
        const targetW = Math.max(window.innerWidth * (window.devicePixelRatio || 1), 1200);
        if (img.naturalWidth <= targetW * 1.35) return;

        try {
            let curW = img.naturalWidth;
            let curH = img.naturalHeight;
            let srcSource = img;

            while (curW * 0.5 >= targetW) {
                const nextW = Math.round(curW * 0.5);
                const nextH = Math.round(curH * 0.5);
                const stepCanvas = document.createElement('canvas');
                stepCanvas.width = nextW;
                stepCanvas.height = nextH;
                const sctx = stepCanvas.getContext('2d');
                sctx.imageSmoothingEnabled = true;
                sctx.imageSmoothingQuality = 'high';
                sctx.drawImage(srcSource, 0, 0, nextW, nextH);
                srcSource = stepCanvas;
                curW = nextW;
                curH = nextH;
            }

            if (srcSource !== img && srcSource.toBlob) {
                img.dataset.downscaled = '1';
                srcSource.toBlob((blob) => {
                    if (!blob) return;
                    if (img.src && img.src.startsWith('blob:')) {
                        STATE.blobUrls.delete(img.src);
                        URL.revokeObjectURL(img.src);
                    }
                    const url = URL.createObjectURL(blob);
                    STATE.blobUrls.add(url);
                    img.src = url;
                }, 'image/png');
            }
        } catch (_) {}
    }

    function updatePreloadBar() {
        const bar = document.getElementById('clean-md-progress');
        if (!bar || STATE.pages.length === 0) return;
        let ready = 0;
        for (const img of STATE.imgPool.values()) {
            if (img.complete && img.naturalWidth > 0) ready++;
        }
        const pct = Math.min(100, Math.round((ready / STATE.pages.length) * 100));
        bar.style.setProperty('width', `${pct}%`, 'important');
        bar.style.setProperty('opacity', pct >= 100 ? '0' : '0.9', 'important');
    }

    function rebuildReadTicks() {
        const ticks = document.getElementById('cmd-read-ticks');
        if (!ticks) return;
        ticks.replaceChildren();
        const count = STATE.pages.length;
        if (count <= 1 || count > 80) return;
        for (let i = 0; i < count; i++) {
            const tDiv = document.createElement('div');
            tDiv.className = 'cmd-read-tick';
            ticks.appendChild(tDiv);
        }
    }

    function updateReadProgressBar() {
        const wrap = document.getElementById('cmd-read-bar-wrap');
        const fill = document.getElementById('cmd-read-bar-fill');
        if (!wrap || !fill) return;
        wrap.classList.toggle('rtl', PREFS.rtl);
        if (STATE.pages.length === 0) {
            fill.style.setProperty('width', '0%', 'important');
            return;
        }
        const coveredIdx = canPairAt(STATE.currentPage) ? STATE.currentPage + 1 : STATE.currentPage;
        const pct = Math.min(100, Math.max(0, ((coveredIdx + 1) / STATE.pages.length) * 100));
        fill.style.setProperty('width', `${pct}%`, 'important');
    }

    function alignSpreadParity(idx) {
        if (!PREFS.spread || PREFS.mode !== 'paged') return idx;
        const baseIdx = PREFS.spreadOffset ? 0 : 1;
        if (idx > baseIdx && ((idx - baseIdx) % 2 === 1) && canPairAt(idx - 1)) {
            return idx - 1;
        }
        return idx;
    }

    function jumpToPage(targetIdx) {
        if (STATE.pages.length === 0) return;
        let clamped = Math.max(0, Math.min(STATE.pages.length - 1, targetIdx));
        if (PREFS.mode === 'paged') {
            clamped = alignSpreadParity(clamped);
            const dir = clamped > STATE.currentPage ? 1 : (clamped < STATE.currentPage ? -1 : 0);
            STATE.currentPage = clamped;
            renderPagedSlot(dir);
        } else {
            STATE.currentPage = clamped;
            if (STATE.stripEls[clamped]) {
                STATE.stripEls[clamped].scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
            onPageProgress(clamped);
            updateChrome();
        }
    }

    function gmApiRequest(method, url, bodyObj = null, bearerToken = null) {
        return new Promise((resolve, reject) => {
            const headers = {
                'Accept': 'application/json',
                'User-Agent': 'MDReader+/0.2-beta (Userscript)'
            };
            if (bodyObj) headers['Content-Type'] = 'application/json';
            if (bearerToken) headers['Authorization'] = `Bearer ${bearerToken}`;

            GM_xmlhttpRequest({
                method,
                url,
                anonymous: true,
                headers,
                data: bodyObj ? JSON.stringify(bodyObj) : undefined,
                timeout: 12000,
                onload: res => {
                    if (res.status >= 200 && res.status < 300) {
                        if (!res.responseText) return resolve(null);
                        try { resolve(JSON.parse(res.responseText)); }
                        catch { resolve(null); }
                    } else {
                        reject(new Error(`HTTP ${res.status}`));
                    }
                },
                onerror: () => reject(new Error('Network error')),
                ontimeout: () => reject(new Error('Timeout'))
            });
        });
    }

    const gmApiGet = (url) => gmApiRequest('GET', url);

    function fetchBlobFallback(url) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url,
                anonymous: true,
                responseType: 'blob',
                timeout: 15000,
                onload: res => {
                    if (res.status >= 200 && res.status < 300 && res.response) {
                        const objUrl = URL.createObjectURL(res.response);
                        STATE.blobUrls.add(objUrl);
                        resolve(objUrl);
                    } else {
                        reject(new Error(`HTTP ${res.status}`));
                    }
                },
                onerror: () => reject(new Error('Network error')),
                ontimeout: () => reject(new Error('Timeout'))
            });
        });
    }

    async function refreshAtHomeBaseUrl(chapterId) {
        if (!chapterId || STATE.activeChapterId !== chapterId) return false;
        if (STATE.atHomeRefreshPromise) return STATE.atHomeRefreshPromise;

        STATE.atHomeRefreshPromise = (async () => {
            try {
                const atHomeRes = await gmApiGet(`${API_BASE}/at-home/server/${chapterId}`);
                if (STATE.activeChapterId !== chapterId || !atHomeRes?.chapter) return false;

                const { baseUrl, chapter } = atHomeRes;
                const files = (PREFS.dataSaver && chapter.dataSaver?.length) ? chapter.dataSaver : chapter.data;
                if (!files?.length) return false;

                const folder = (PREFS.dataSaver && chapter.dataSaver?.length) ? 'data-saver' : 'data';
                STATE.chapterHash = chapter.hash;
                STATE.atHomeFetchedAt = Date.now();
                STATE.pages = files.map(file => `${baseUrl}/${folder}/${chapter.hash}/${file}`);

                for (const [idx, img] of STATE.imgPool.entries()) {
                    if ((!img.complete || img.naturalWidth === 0) && STATE.pages[idx]) {
                        img.src = STATE.pages[idx];
                    }
                }
                return true;
            } catch (_) {
                return false;
            } finally {
                STATE.atHomeRefreshPromise = null;
            }
        })();

        return STATE.atHomeRefreshPromise;
    }

    function getMangaDexAuthToken() {
        const stores = [window.localStorage, window.sessionStorage];
        for (const store of stores) {
            if (!store) continue;
            try {
                for (let i = 0; i < store.length; i++) {
                    const key = store.key(i);
                    if (!key) continue;
                    if (key.startsWith('oidc.user:') || key.includes('auth') || key.includes('token')) {
                        const raw = store.getItem(key);
                        if (!raw || !raw.includes('access_token')) continue;
                        const parsed = JSON.parse(raw);
                        if (parsed && typeof parsed.access_token === 'string' && parsed.access_token.length > 20) {
                            return parsed.access_token;
                        }
                    }
                }
            } catch (_) {}
        }
        return null;
    }

    async function syncReadMarkersFromApi(mangaId) {
        if (!mangaId) return;
        const token = getMangaDexAuthToken();
        if (!token) return;
        try {
            const res = await gmApiRequest('GET', `${API_BASE}/manga/${mangaId}/read`, null, token);
            if (Array.isArray(res?.data)) {
                for (const id of res.data) STATE.markedReadSet.add(id);
                updateChrome();
                if (STATE.chMenuOpen) rebuildChapterDropdown();
            }
        } catch (_) {}
    }

    async function markChapterAsRead(mangaId, chapterId) {
        if (!mangaId || !chapterId || STATE.markedReadSet.has(chapterId)) return;
        const token = getMangaDexAuthToken();
        if (!token) return;

        STATE.markedReadSet.add(chapterId);
        if (STATE.chMenuOpen) rebuildChapterDropdown();
        try {
            await gmApiRequest(
                'POST',
                `${API_BASE}/manga/${mangaId}/read`,
                { chapterIdsRead: [chapterId] },
                token
            );
            updateChrome();
        } catch (_) {
            STATE.markedReadSet.delete(chapterId);
        }
    }

    async function loadChapterForumStats(chapterId) {
        STATE.forumThreadId = null;
        STATE.forumReplies = null;
        STATE.forumLoadedUrl = null;
        updateChrome();
        try {
            const statsRes = await gmApiGet(`${API_BASE}/statistics/chapter/${chapterId}`);
            if (STATE.activeChapterId !== chapterId) return;
            const comments = statsRes?.statistics?.[chapterId]?.comments;
            if (comments?.threadId) {
                STATE.forumThreadId = comments.threadId;
                STATE.forumReplies = typeof comments.repliesCount === 'number' ? comments.repliesCount : 0;
                updateChrome();
            }
        } catch (_) {}
    }

function gmForumRequest(method, targetUrl, bodyData = null, extraHeaders = {}) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method,
                url: targetUrl,
                anonymous: false, // sends your real forums.mangadex.org session cookies
                headers: Object.assign({
                    'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8'
                }, extraHeaders),
                data: bodyData || undefined,
                timeout: 15000,
                onload: res => {
                    if (res.status >= 200 && res.status < 400) {
                        resolve({
                            html: res.responseText || '',
                            finalUrl: res.finalUrl || targetUrl
                        });
                    } else {
                        reject(new Error(`HTTP ${res.status}`));
                    }
                },
                onerror: () => reject(new Error('Network error')),
                ontimeout: () => reject(new Error('Timeout'))
            });
        });
    }

    async function loadForumUrlIntoFrame(targetUrl) {
        const frame = document.getElementById('cmd-forum-frame');
        const extLink = document.getElementById('cmd-forum-ext');
        if (!frame) return;

        if (extLink) extLink.href = targetUrl;
        STATE.forumLoadedUrl = targetUrl;
        frame.srcdoc = `<!doctype html><html><body style="background:#191a1c;color:#a1a1aa;font-family:monospace;padding:16px;font-size:12px;">Loading ${targetUrl}...</body></html>`;

        try {
            const { html, finalUrl } = await gmForumRequest('GET', targetUrl);
            if (extLink) extLink.href = finalUrl;

            const helperScript = `
                <base href="${finalUrl}">
                <style>
                    .p-body-inner { padding-left: 8px !important; padding-right: 8px !important; }
                    .p-footer, .p-breadcrumbs--bottom { display: none !important; }
                </style>
                <script>
                    document.addEventListener('click', (e) => {
                        const a = e.target.closest('a[href]');
                        if (!a) return;
                        const href = a.getAttribute('href');
                        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
                        const resolved = new URL(a.href, document.baseURI);
                        if (resolved.hostname === 'forums.mangadex.org') {
                            e.preventDefault();
                            window.parent.postMessage({ type: 'cmd-forum-nav', url: resolved.href }, '*');
                        } else {
                            a.target = '_blank';
                            a.rel = 'noopener noreferrer';
                        }
                    }, true);

                    document.addEventListener('submit', (e) => {
                        const form = e.target;
                        if (!form || !form.action) return;
                        const resolved = new URL(form.action, document.baseURI);
                        if (resolved.hostname !== 'forums.mangadex.org') return;
                        e.preventDefault();
                        const fd = new FormData(form);
                        const params = new URLSearchParams();
                        for (const [k, v] of fd.entries()) {
                            if (typeof v === 'string') params.append(k, v);
                        }
                        window.parent.postMessage({
                            type: 'cmd-forum-submit',
                            url: resolved.href,
                            method: (form.method || 'POST').toUpperCase(),
                            body: params.toString()
                        }, '*');
                    }, true);
                <\/script>
            `;

            const patchedHtml = html.includes('<head>')
                ? html.replace('<head>', `<head>${helperScript}`)
                : `${helperScript}${html}`;

            frame.removeAttribute('src');
            frame.srcdoc = patchedHtml;
        } catch (err) {
            frame.srcdoc = `<!doctype html><html><body style="background:#191a1c;color:#f87171;font-family:monospace;padding:16px;font-size:12px;">Failed to load forum page (${err.message}).<br><br><a href="${targetUrl}" target="_blank" style="color:#ff6740;">Open directly in tab ↗</a></body></html>`;
        }
    }

    window.addEventListener('message', async (e) => {
        if (!e.data || typeof e.data !== 'object') return;
        if (e.data.type === 'cmd-forum-nav' && e.data.url) {
            loadForumUrlIntoFrame(e.data.url);
        } else if (e.data.type === 'cmd-forum-submit' && e.data.url) {
            try {
                const { finalUrl } = await gmForumRequest(
                    e.data.method || 'POST',
                    e.data.url,
                    e.data.body,
                    { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }
                );
                loadForumUrlIntoFrame(finalUrl);
            } catch (_) {
                loadForumUrlIntoFrame(e.data.url);
            }
        }
    });

let forumPopupRef = null;

    function openForumThread() {
        if (!STATE.forumThreadId) return;
        const threadUrl = `https://forums.mangadex.org/threads/${STATE.forumThreadId}`;

        if (!PREFS.forumInReader) {
            window.open(threadUrl, '_blank', 'noopener,noreferrer');
            return;
        }

        if (forumPopupRef && !forumPopupRef.closed) {
            if (STATE.forumLoadedUrl !== threadUrl) {
                forumPopupRef.location.href = threadUrl;
                STATE.forumLoadedUrl = threadUrl;
            }
            forumPopupRef.focus();
            return;
        }

        const w = Math.min(540, Math.floor(window.screen.availWidth * 0.42));
        const h = Math.min(760, Math.floor(window.screen.availHeight * 0.82));
        const left = Math.max(0, window.screenX + window.outerWidth - w - 24);
        const top = Math.max(0, window.screenY + 72);

        forumPopupRef = window.open(
            threadUrl,
            'mdreader_forum_mini',
            `popup=yes,width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
        );
        STATE.forumLoadedUrl = threadUrl;

        // fallback if firefox popup blocker intercepted it
        if (!forumPopupRef) {
            window.open(threadUrl, '_blank', 'noopener,noreferrer');
        }
    }

    function onPageProgress(pageIdx) {
        if (!STATE.activeChapterId || STATE.pages.length === 0) return;
        const threshold = Math.max(0, Math.floor(STATE.pages.length * 0.75) - 1);
        if (pageIdx >= threshold && STATE.mangaId) {
            markChapterAsRead(STATE.mangaId, STATE.activeChapterId);
        }
        if (STATE.nextChapterId && pageIdx >= Math.floor(STATE.pages.length * 0.45)) {
            prefetchNextChapter(STATE.nextChapterId);
        }
    }

    function getOrCreatePageImg(idx, onReady = null) {
        const tokenExpired = STATE.atHomeFetchedAt > 0 && (Date.now() - STATE.atHomeFetchedAt > AT_HOME_TTL_MS);
        if (tokenExpired && STATE.activeChapterId) {
            refreshAtHomeBaseUrl(STATE.activeChapterId);
        }

        if (STATE.imgPool.has(idx)) {
            const existing = STATE.imgPool.get(idx);
            applyCropToImg(existing, idx);
            if (onReady && existing.complete && existing.naturalWidth > 0) {
                queueMicrotask(onReady);
            } else if (onReady) {
                existing.addEventListener('load', onReady, { once: true });
            }
            return existing;
        }

        const img = document.createElement('img');
        img.className = 'clean-md-page';
        img.dataset.idx = idx;
        img.decoding = 'async';
        img.crossOrigin = 'anonymous';
        img.fetchPriority = Math.abs(idx - STATE.currentPage) <= 3 ? 'high' : 'low';
        let triedNoCors = false;
        let triedTokenRefresh = false;
        let triedBlobFallback = false;

        const markReady = () => {
            img.style.minHeight = '0';
            if (img.naturalWidth && img.naturalHeight) {
                if (!STATE.dims.has(idx)) {
                    STATE.dims.set(idx, { w: img.naturalWidth, h: img.naturalHeight });
                }
                const natW = STATE.dims.get(idx).w;
                img.dataset.natW = '1';
                img.style.setProperty('--cmd-nat-w', `${natW}px`);
                applyCropToImg(img, idx);
                maybeDownscaleSharp(img);
            }
            img.classList.add('loaded');
            updatePreloadBar();
            if (onReady) onReady();
        };

        img.onload = () => {
            if (img.dataset.downscaled === 'done') return;
            if (img.dataset.downscaled === '1') {
                img.dataset.downscaled = 'done';
                return;
            }
            if (img.decode) img.decode().then(markReady).catch(markReady);
            else markReady();
        };
        img.onerror = async () => {
            if (!triedNoCors) {
                triedNoCors = true;
                img.removeAttribute('crossorigin');
                img.src = STATE.pages[idx];
                return;
            }
            if (!triedTokenRefresh && STATE.atHomeFetchedAt > 0 && (Date.now() - STATE.atHomeFetchedAt > AT_HOME_TTL_MS)) {
                triedTokenRefresh = true;
                const refreshed = await refreshAtHomeBaseUrl(STATE.activeChapterId);
                if (refreshed && STATE.pages[idx]) {
                    img.src = STATE.pages[idx];
                    return;
                }
            }
            if (!triedBlobFallback) {
                triedBlobFallback = true;
                try {
                    img.src = await fetchBlobFallback(STATE.pages[idx]);
                    return;
                } catch (_) {}
            }
            img.style.minHeight = '120px';
            img.alt = `${t('pageWord')} ${idx + 1}`;
            img.classList.add('loaded');
            updatePreloadBar();
        };

        img.src = STATE.pages[idx];
        STATE.imgPool.set(idx, img);
        return img;
    }

    async function startFullChapterPreload(chapterId, startIdx = 0) {
        STATE.preloadAbort = false;
        const total = STATE.pages.length;
        if (total === 0) return;

        const visited = new Set();
        const order = [];
        const pushIdx = (i) => {
            if (i >= 0 && i < total && !visited.has(i)) {
                visited.add(i);
                order.push(i);
            }
        };

        for (let i = startIdx; i < total; i++) pushIdx(i);
        for (let i = startIdx - 1; i >= 0; i--) pushIdx(i);

        let cursor = 0;
        const worker = async () => {
            while (!STATE.preloadAbort && STATE.activeChapterId === chapterId && cursor < order.length) {
                const anchor = STATE.currentPage;
                for (let look = anchor; look <= Math.min(total - 1, anchor + 2); look++) {
                    if (!STATE.imgPool.has(look)) getOrCreatePageImg(look);
                }

                const idx = order[cursor++];
                const img = getOrCreatePageImg(idx);
                if (!img.complete) {
                    await new Promise(res => {
                        img.addEventListener('load', res, { once: true });
                        img.addEventListener('error', res, { once: true });
                    });
                }
            }
        };

        const workers = Array.from({ length: Math.min(4, total) }, () => worker());
        await Promise.all(workers);
        if (!STATE.preloadAbort && STATE.activeChapterId === chapterId && STATE.nextChapterId) {
            prefetchNextChapter(STATE.nextChapterId);
        }
    }

    async function prefetchNextChapter(nextId) {
        if (!nextId || (STATE.nextChapterPrefetch && STATE.nextChapterPrefetch.chapterId === nextId)) return;
        STATE.nextChapterPrefetch = { chapterId: nextId, pages: null, chapterNum: null, fetchedAt: 0, warmedImgs: [] };
        try {
            const [metaRes, atHomeRes] = await Promise.all([
                gmApiGet(`${API_BASE}/chapter/${nextId}`).catch(() => null),
                gmApiGet(`${API_BASE}/at-home/server/${nextId}`)
            ]);
            if (!STATE.nextChapterPrefetch || STATE.nextChapterPrefetch.chapterId !== nextId) return;
            const ch = atHomeRes?.chapter;
            const files = (PREFS.dataSaver && ch?.dataSaver?.length) ? ch.dataSaver : (ch?.data || []);
            const folder = (PREFS.dataSaver && ch?.dataSaver?.length) ? 'data-saver' : 'data';
            const urls = files.map(f => `${atHomeRes.baseUrl}/${folder}/${ch.hash}/${f}`);
            STATE.nextChapterPrefetch.pages = urls;
            STATE.nextChapterPrefetch.fetchedAt = Date.now();
            STATE.nextChapterPrefetch.chapterNum = metaRes?.data?.attributes?.chapter || 'Oneshot';
            STATE.nextChapterPrefetch.warmedImgs = urls.slice(0, 6).map(u => {
                const warm = new Image();
                warm.decoding = 'async';
                warm.src = u;
                if (warm.decode) warm.decode().catch(() => {});
                return warm;
            });
        } catch (_) {
            STATE.nextChapterPrefetch = null;
        }
    }

    function isWidePage(idx) {
        const d = STATE.dims.get(idx);
        return d ? d.w > d.h * 1.15 : false;
    }

    function canPairAt(idx) {
        if (!PREFS.spread || PREFS.mode !== 'paged') return false;
        const baseIdx = PREFS.spreadOffset ? 0 : 1;
        if (idx < baseIdx) return false;
        if (((idx - baseIdx) % 2) !== 0) return false;
        if (idx + 1 >= STATE.pages.length) return false;
        if (isWidePage(idx) || isWidePage(idx + 1)) return false;
        return true;
    }

    function getPagedStep() {
        return canPairAt(STATE.currentPage) ? 2 : 1;
    }

    function applyThemeAndStage(root, stage) {
        if (root) {
            root.classList.remove('theme-auto', 'theme-oled', 'theme-slate', 'theme-sepia');
            root.classList.add(`theme-${PREFS.theme}`);
            syncMangaDexTheme(root);
            root.classList.toggle('zen-mode', STATE.zenMode);
            root.style.setProperty('--cmd-spread-gap', `${PREFS.spreadGap}px`);

            const baseSepia = PREFS.theme === 'sepia' ? 'sepia(24%) ' : '';
            const filterVal = `${baseSepia}brightness(${PREFS.brightness}%) contrast(${PREFS.contrast}%)`;
            root.style.setProperty('--cmd-img-filter', filterVal);
            for (const img of STATE.imgPool.values()) {
                img.style.setProperty('filter', filterVal, 'important');
            }

            const dict = I18N[PREFS.uiLang] || I18N.en;
            root.dir = dict.dir || 'ltr';
        }
        if (stage) {
            stage.classList.remove('paged-mode', 'fit-width', 'fit-height', 'fit-original', 'zoomed');
            stage.classList.add(`fit-${PREFS.fit}`);
            if (PREFS.zoom > 1) stage.classList.add('zoomed');
            stage.style.setProperty('--cmd-zoom', String(PREFS.zoom));
            if (PREFS.mode === 'paged') {
                stage.classList.add('paged-mode');
            }
        }
    }

    function renderStage() {
        const root = document.getElementById('clean-md-root');
        const stage = document.getElementById('clean-md-stage');
        if (!stage) return;
        stage.replaceChildren();
        applyThemeAndStage(root, stage);
        STATE.lastRenderedPage = -1;
        STATE.stripEls = [];
        rebuildReadTicks();

        if (PREFS.mode === 'strip') {
            STATE.stripEls = STATE.pages.map((_, idx) => {
                const img = getOrCreatePageImg(idx);
                img.classList.add('strip-fade');
                applyCropToImg(img, idx);
                if (!img.complete) img.style.minHeight = '65vh';
                stage.appendChild(img);
                return img;
            });

            const footer = document.createElement('button');
            footer.id = 'cmd-strip-footer';
            if (STATE.nextChapterId) {
                footer.textContent = t('nextChBanner');
                footer.onclick = () => {
                    markChapterAsRead(STATE.mangaId, STATE.activeChapterId);
                    navigateToChapter(STATE.nextChapterId);
                };
            } else {
                footer.classList.add('disabled');
                footer.textContent = t('endSeries');
            }
            stage.appendChild(footer);

            if (STATE.stripEls[STATE.currentPage]) {
                STATE.stripEls[STATE.currentPage].scrollIntoView({ behavior: 'instant', block: 'start' });
            }
            onPageProgress(STATE.currentPage);
        } else {
            STATE.currentPage = alignSpreadParity(STATE.currentPage);
            renderPagedSlot(0);
        }
        updateChrome();
    }

    function renderPagedSlot(turnDirection = 0) {
        const root = document.getElementById('clean-md-root');
        const stage = document.getElementById('clean-md-stage');
        if (!stage) return;
        applyThemeAndStage(root, stage);

        if (root) {
            root.scrollTop = 0;
            root.scrollLeft = 0;
        }

        const prevIncoming = stage.querySelector('.clean-md-slide.incoming');
        let outgoingClone = null;
        if (prevIncoming && turnDirection !== 0) {
            outgoingClone = prevIncoming.cloneNode(true);
            outgoingClone.classList.remove('incoming', 'anim-in-next', 'anim-in-prev');
            outgoingClone.classList.add('outgoing', turnDirection > 0 ? 'anim-out-next' : 'anim-out-prev');
            outgoingClone.addEventListener('animationend', () => outgoingClone.remove(), { once: true });
        }

        const idx = STATE.currentPage;
        const paired = canPairAt(idx);

        const slide = document.createElement('div');
        slide.className = 'clean-md-slide incoming';
        if (PREFS.rtl) slide.classList.add('rtl');
        if (paired) slide.classList.add('is-pair');

        if (turnDirection > 0) slide.classList.add('anim-in-next');
        else if (turnDirection < 0) slide.classList.add('anim-in-prev');

        const onDimsLoaded = () => {
            if (PREFS.spread && PREFS.mode === 'paged' && STATE.currentPage === idx) {
                const nowPaired = canPairAt(idx);
                if (nowPaired !== paired) renderPagedSlot(0);
            }
        };

        if (paired) {
            const img1 = getOrCreatePageImg(idx, onDimsLoaded);
            const img2 = getOrCreatePageImg(idx + 1, onDimsLoaded);
            img1.classList.remove('strip-fade');
            img2.classList.remove('strip-fade');
            img1.style.minHeight = '0';
            img2.style.minHeight = '0';
            applyCropToImg(img1, idx);
            applyCropToImg(img2, idx + 1);
            slide.append(img1, img2);
        } else {
            const img1 = getOrCreatePageImg(idx, onDimsLoaded);
            img1.classList.remove('strip-fade');
            img1.style.minHeight = '0';
            applyCropToImg(img1, idx);
            slide.append(img1);
        }

        if (outgoingClone) {
            stage.replaceChildren(outgoingClone, slide);
        } else {
            stage.replaceChildren(slide);
        }

        STATE.lastRenderedPage = idx;
        onPageProgress(idx);
        updateChrome();
    }

    function stepPaged(delta) {
        if (PREFS.mode !== 'paged') return;
        if (delta > 0) {
            const step = getPagedStep();
            if (STATE.currentPage + step < STATE.pages.length) {
                STATE.currentPage += step;
                renderPagedSlot(1);
            } else if (STATE.nextChapterId) {
                markChapterAsRead(STATE.mangaId, STATE.activeChapterId);
                navigateToChapter(STATE.nextChapterId);
            }
        } else if (delta < 0) {
            if (STATE.currentPage > 0) {
                const candidateTwo = STATE.currentPage - 2;
                const backStep = (PREFS.spread && candidateTwo >= 0 && canPairAt(candidateTwo)) ? 2 : 1;
                STATE.currentPage = Math.max(0, STATE.currentPage - backStep);
                renderPagedSlot(-1);
            } else if (STATE.prevChapterId) {
                navigateToChapter(STATE.prevChapterId);
            }
        }
    }

    function setZoom(newZoom) {
        PREFS.zoom = Math.max(0.5, Math.min(3, Math.round(newZoom * 100) / 100));
        savePrefs();
        const root = document.getElementById('clean-md-root');
        const stage = document.getElementById('clean-md-stage');
        if (stage) applyThemeAndStage(root, stage);
        updateChrome();
    }

    function closeAllPopovers() {
        STATE.helpOpen = false;
        STATE.settingsOpen = false;
        STATE.chMenuOpen = false;
        STATE.forumOpen = false;
        STATE.rebindingAction = null;
        document.getElementById('cmd-help-card')?.classList.remove('open');
        document.getElementById('cmd-settings-card')?.classList.remove('open');
        document.getElementById('cmd-ch-dropdown')?.classList.remove('open');
        document.getElementById('cmd-forum-modal')?.classList.remove('open');
    }

    function toggleHelpCard(forceState) {
        const next = typeof forceState === 'boolean' ? forceState : !STATE.helpOpen;
        closeAllPopovers();
        STATE.helpOpen = next;
        if (STATE.helpOpen) rebuildHelpCard();
        document.getElementById('cmd-help-card')?.classList.toggle('open', STATE.helpOpen);
        updateChrome();
        wakeHud();
    }

    function toggleSettingsCard(forceState) {
        const next = typeof forceState === 'boolean' ? forceState : !STATE.settingsOpen;
        closeAllPopovers();
        STATE.settingsOpen = next;
        if (STATE.settingsOpen) rebuildSettingsCard();
        document.getElementById('cmd-settings-card')?.classList.toggle('open', STATE.settingsOpen);
        updateChrome();
        wakeHud();
    }

    function toggleChapterDropdown(forceState) {
        if (STATE.feedItems.length === 0) return;
        const next = typeof forceState === 'boolean' ? forceState : !STATE.chMenuOpen;
        closeAllPopovers();
        STATE.chMenuOpen = next;
        if (STATE.chMenuOpen) rebuildChapterDropdown();
        document.getElementById('cmd-ch-dropdown')?.classList.toggle('open', STATE.chMenuOpen);
        wakeHud();
    }

    function exitToTitle() {
        const target = STATE.mangaId ? `/title/${STATE.mangaId}` : '/';
        cleanupViewer(false);
        history.pushState({}, '', target);
        window.dispatchEvent(new PopStateEvent('popstate'));
    }

    function wakeHud() {
        const root = document.getElementById('clean-md-root');
        if (!root) return;
        root.classList.add('hud-active');
        clearTimeout(STATE.hudTimer);
        STATE.hudTimer = setTimeout(() => {
            if (!STATE.helpOpen && !STATE.settingsOpen && !STATE.chMenuOpen && !STATE.forumOpen && !STATE.scrubbing) {
                root.classList.remove('hud-active');
            }
        }, 2000);
    }

    function formatKeyBadge(k) {
        if (k === ' ') return 'Space';
        if (k === 'ArrowRight') return '→';
        if (k === 'ArrowLeft') return '←';
        if (k === 'ArrowUp') return '↑';
        if (k === 'ArrowDown') return '↓';
        return k.length === 1 ? k.toUpperCase() : k;
    }

    function updateChrome() {
        const root = document.getElementById('clean-md-root');
        const stage = document.getElementById('clean-md-stage');
        applyThemeAndStage(root, stage);

        const chLabel = document.getElementById('cmd-ch-label');
        const prevBtn = document.getElementById('cmd-prev-ch');
        const nextBtn = document.getElementById('cmd-next-ch');
        const zoomVal = document.getElementById('cmd-zoom-val');
        const zoomOut = document.getElementById('cmd-zoom-out');
        const zoomIn = document.getElementById('cmd-zoom-in');

        if (chLabel && !chLabel.dataset.external) {
            if (STATE.pages.length > 0) {
                const paired = canPairAt(STATE.currentPage);
                const pageStr = paired
                    ? `${STATE.currentPage + 1}-${STATE.currentPage + 2}/${STATE.pages.length}`
                    : `${STATE.currentPage + 1}/${STATE.pages.length}`;
                const check = STATE.markedReadSet.has(STATE.activeChapterId) ? ' ✓' : '';
                const caret = STATE.feedItems.length > 0 ? ' ▾' : '';
                chLabel.textContent = `Ch.${STATE.chapterNum ?? '?'} / ${pageStr}${check}${caret}`;
            } else {
                chLabel.textContent = `Ch.${STATE.chapterNum ?? '?'} / ...`;
            }
        }

        if (prevBtn) {
            prevBtn.disabled = !STATE.prevChapterId;
            prevBtn.title = `${t('prevCh')} (${formatKeyBadge(PREFS.binds.prevCh)})`;
        }
        if (nextBtn) {
            nextBtn.disabled = !STATE.nextChapterId;
            nextBtn.title = `${t('nextCh')} (${formatKeyBadge(PREFS.binds.nextCh)})`;
        }
        if (zoomOut) zoomOut.title = `${t('zoomOut')} (-)`;
        if (zoomIn) zoomIn.title = `${t('zoomIn')} (+)`;
        if (zoomVal) {
            zoomVal.textContent = `${PREFS.zoom}x`;
            zoomVal.title = `${t('zoomReset')} (0)`;
        }

        const btnHome = document.getElementById('cmd-btn-home');
        const btn2Page = document.getElementById('cmd-btn-2page');
        const btn1Page = document.getElementById('cmd-btn-1page');
        const btnStrip = document.getElementById('cmd-btn-strip');
        const btnFit = document.getElementById('cmd-btn-fit');
        const btnDir = document.getElementById('cmd-btn-dir');
        const btnForum = document.getElementById('cmd-btn-forum');
        const btnForumBadge = document.getElementById('cmd-forum-badge');
        const btnFs = document.getElementById('cmd-btn-fs');
        const btnSettings = document.getElementById('cmd-btn-settings');
        const btnHelp = document.getElementById('cmd-btn-help');

        if (btnHome) btnHome.title = `${t('backTitle')} (Esc)`;
        if (btn2Page) {
            btn2Page.classList.toggle('active', PREFS.mode === 'paged' && PREFS.spread);
            btn2Page.title = `${t('spreadMode')} (${formatKeyBadge(PREFS.binds.spread)})`;
        }
        if (btn1Page) {
            btn1Page.classList.toggle('active', PREFS.mode === 'paged' && !PREFS.spread);
            btn1Page.title = `${t('pagedStrip')} (${formatKeyBadge(PREFS.binds.mode)})`;
        }
        if (btnStrip) {
            btnStrip.classList.toggle('active', PREFS.mode === 'strip');
            btnStrip.title = `${t('pagedStrip')} (${formatKeyBadge(PREFS.binds.mode)})`;
        }
        if (btnFit) btnFit.title = `${t('fitMode')}: ${PREFS.fit.toUpperCase()} (${formatKeyBadge(PREFS.binds.fit)})`;
        if (btnDir) {
            btnDir.classList.toggle('active', PREFS.rtl);
            btnDir.title = `${t('dirToggle')}: ${PREFS.rtl ? 'RTL' : 'LTR'} (${formatKeyBadge(PREFS.binds.rtl)})`;
        }
        if (btnForum) {
            btnForum.disabled = !STATE.forumThreadId;
            btnForum.classList.toggle('active', STATE.forumOpen);
            btnForum.title = `${t('forumThread')} (${formatKeyBadge(PREFS.binds.forum)})`;
        }
        if (btnForumBadge) {
            if (STATE.forumThreadId && STATE.forumReplies != null) {
                btnForumBadge.style.display = 'block';
                btnForumBadge.textContent = STATE.forumReplies > 99 ? '99+' : String(STATE.forumReplies);
            } else {
                btnForumBadge.style.display = 'none';
            }
        }
        if (btnFs) btnFs.title = t('fullscreen');
        if (btnSettings) {
            btnSettings.classList.toggle('active', STATE.settingsOpen);
            btnSettings.title = `${t('settings')} (${formatKeyBadge(PREFS.binds.settings)})`;
        }
        if (btnHelp) {
            btnHelp.classList.toggle('active', STATE.helpOpen);
            btnHelp.title = `${t('shortcuts')} (?)`;
        }

        updateReadProgressBar();
    }

    function rebuildChapterDropdown() {
        const dd = document.getElementById('cmd-ch-dropdown');
        if (!dd) return;
        dd.replaceChildren();

        for (const item of STATE.feedItems) {
            const chNum = item.attributes?.chapter ?? 'Oneshot';
            const chTitle = item.attributes?.title ? ` — ${item.attributes.title}` : '';
            const chLang = item.attributes?.translatedLanguage || '';
            const chKey = item.attributes?.chapter != null ? `ch:${item.attributes.chapter}` : `id:${item.id}`;
            const uploads = STATE.allUploadsByCh.get(chKey) || [item];

            const row = document.createElement('div');
            row.className = 'cmd-ch-item';
            const isCurrentGroup = uploads.some(u => u.id === STATE.activeChapterId);
            if (isCurrentGroup) row.classList.add('active');

            const top = document.createElement('div');
            top.className = 'cmd-ch-item-top';
            const left = document.createElement('span');
            left.textContent = `Ch.${chNum}${chTitle}`;
            left.style.overflow = 'hidden';
            left.style.textOverflow = 'ellipsis';
            left.style.whiteSpace = 'nowrap';

            const right = document.createElement('span');
            const isRead = uploads.some(u => STATE.markedReadSet.has(u.id));
            right.textContent = `${chLang.toUpperCase()}${isRead ? ' ✓' : ''}`;
            right.style.color = isRead ? 'var(--cmd-accent)' : 'var(--cmd-muted)';
            right.style.flexShrink = '0';

            top.append(left, right);
            row.appendChild(top);

            if (uploads.length > 0) {
                const groupsWrap = document.createElement('div');
                groupsWrap.className = 'cmd-ch-groups';
                for (const up of uploads) {
                    const grpRel = up.relationships?.find(r => r.type === 'scanlation_group');
                    const grpName = grpRel?.attributes?.name || t('groupLabel');
                    const chip = document.createElement('span');
                    chip.className = 'cmd-group-chip';
                    if (up.id === STATE.activeChapterId) chip.classList.add('active');
                    chip.textContent = grpName;
                    chip.onclick = (e) => {
                        e.stopPropagation();
                        closeAllPopovers();
                        if (up.id !== STATE.activeChapterId) navigateToChapter(up.id);
                    };
                    groupsWrap.appendChild(chip);
                }
                row.appendChild(groupsWrap);
            }

            row.onclick = () => {
                closeAllPopovers();
                if (item.id !== STATE.activeChapterId) navigateToChapter(item.id);
            };
            dd.appendChild(row);
        }

        requestAnimationFrame(() => {
            dd.querySelector('.cmd-ch-item.active')?.scrollIntoView({ block: 'nearest' });
        });
    }

    function rebuildHelpCard() {
        const helpCard = document.getElementById('cmd-help-card');
        if (!helpCard) return;
        helpCard.replaceChildren();

        const brandHeader = document.createElement('div');
        brandHeader.className = 'cmd-brand-header';
        const brandTitle = document.createElement('span');
        brandTitle.className = 'cmd-brand-title';
        brandTitle.textContent = 'MDReader+';
        const brandVer = document.createElement('span');
        brandVer.className = 'cmd-brand-ver';
        brandVer.textContent = 'v0.2-beta';
        brandHeader.append(brandTitle, brandVer);
        helpCard.appendChild(brandHeader);

        const shortcuts = [
            [t('nextPrevPage'), `${formatKeyBadge(PREFS.binds.prevPage)} / ${formatKeyBadge(PREFS.binds.nextPage)}`],
            [t('scrollVert'), '↑ / ↓'],
            [t('nextPrevCh'), `${formatKeyBadge(PREFS.binds.prevCh)} / ${formatKeyBadge(PREFS.binds.nextCh)}`],
            [t('pagedStrip'), formatKeyBadge(PREFS.binds.mode)],
            [t('spreadMode'), formatKeyBadge(PREFS.binds.spread)],
            [t('spreadOffset'), `Shift+${formatKeyBadge(PREFS.binds.spread)}`],
            [t('fitMode'), formatKeyBadge(PREFS.binds.fit)],
            [t('dirToggle'), formatKeyBadge(PREFS.binds.rtl)],
            [t('cropBorders'), formatKeyBadge(PREFS.binds.crop)],
            [t('zenHud'), formatKeyBadge(PREFS.binds.zen)],
            [t('forumThread'), formatKeyBadge(PREFS.binds.forum)],
            [t('settings'), formatKeyBadge(PREFS.binds.settings)],
            [t('zoom'), '- / + / 0'],
            [t('shortcuts'), '?'],
            [t('backTitle'), 'Esc']
        ];
        for (const [label, key] of shortcuts) {
            const row = document.createElement('div');
            row.className = 'cmd-help-row';
            const lSpan = document.createElement('span');
            lSpan.textContent = label;
            const kSpan = document.createElement('span');
            kSpan.className = 'cmd-help-key';
            kSpan.textContent = key;
            row.append(lSpan, kSpan);
            helpCard.appendChild(row);
        }

        const creditFooter = document.createElement('div');
        creditFooter.className = 'cmd-credit-footer';
        creditFooter.textContent = 'PS2Comrade';
        helpCard.appendChild(creditFooter);
    }

    function rebuildSettingsCard() {
        const card = document.getElementById('cmd-settings-card');
        if (!card) return;
        card.replaceChildren();

        const header = document.createElement('div');
        header.className = 'cmd-brand-header';
        const title = document.createElement('span');
        title.className = 'cmd-brand-title';
        title.textContent = t('settingsTitle');
        const ver = document.createElement('span');
        ver.className = 'cmd-brand-ver';
        ver.textContent = 'v0.2-beta';
        header.append(title, ver);
        card.appendChild(header);

        const addRow = (labelText, controlEl) => {
            const row = document.createElement('div');
            row.className = 'cmd-set-row';
            const lbl = document.createElement('span');
            lbl.textContent = labelText;
            row.append(lbl, controlEl);
            card.appendChild(row);
        };

        const langSec = document.createElement('div');
        langSec.className = 'cmd-set-section';
        langSec.style.borderTop = 'none';
        langSec.style.marginTop = '0';
        langSec.style.paddingTop = '0';
        langSec.textContent = t('langSection');
        card.appendChild(langSec);

        const langSel = document.createElement('select');
        langSel.className = 'cmd-set-select';
        for (const [code, info] of Object.entries(I18N)) {
            const opt = document.createElement('option');
            opt.value = code;
            opt.textContent = info.name;
            if (PREFS.uiLang === code) opt.selected = true;
            langSel.appendChild(opt);
        }
        langSel.onchange = () => {
            PREFS.uiLang = langSel.value;
            savePrefs();
            updateChrome();
            rebuildSettingsCard();
        };
        addRow(t('uiLang'), langSel);

        const fbInput = document.createElement('input');
        fbInput.type = 'text';
        fbInput.className = 'cmd-set-input';
        fbInput.value = PREFS.fallbackLangs;
        fbInput.placeholder = 'en, ja, fr, ru';
        fbInput.onchange = () => {
            PREFS.fallbackLangs = fbInput.value.trim();
            savePrefs();
            STATE.feedCache.clear();
            if (STATE.mangaId && STATE.activeChapterId) {
                loadAdjacentChapters(STATE.mangaId, STATE.activeChapterId, STATE.lang);
            }
        };
        addRow(t('fallbackLangs'), fbInput);

        const fbHint = document.createElement('div');
        fbHint.className = 'cmd-set-hint';
        fbHint.textContent = t('fallbackHint');
        card.appendChild(fbHint);

        const visSec = document.createElement('div');
        visSec.className = 'cmd-set-section';
        visSec.textContent = t('displaySection');
        card.appendChild(visSec);

        const themeSel = document.createElement('select');
        themeSel.className = 'cmd-set-select';
        const themes = [
            ['auto', t('themeAuto')],
            ['oled', t('themeOled')],
            ['slate', t('themeSlate')],
            ['sepia', t('themeSepia')]
        ];
        for (const [val, label] of themes) {
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = label;
            if (PREFS.theme === val) opt.selected = true;
            themeSel.appendChild(opt);
        }
        themeSel.onchange = () => {
            PREFS.theme = themeSel.value;
            savePrefs();
            updateChrome();
        };
        addRow(t('themePreset'), themeSel);

        const forumBtn = document.createElement('button');
        forumBtn.className = `cmd-set-toggle ${PREFS.forumInReader ? 'on' : ''}`;
        forumBtn.textContent = PREFS.forumInReader ? t('forumWindow') : t('forumTab');
        forumBtn.onclick = () => {
            PREFS.forumInReader = !PREFS.forumInReader;
            savePrefs();
            rebuildSettingsCard();
        };
        addRow(t('forumMode'), forumBtn);

        const makeRange = (min, max, val, labelPrefix, onInput) => {
            const row = document.createElement('div');
            row.className = 'cmd-set-row';
            const lbl = document.createElement('span');
            lbl.textContent = `${labelPrefix} (${val}%)`;
            const r = document.createElement('input');
            r.type = 'range';
            r.className = 'cmd-set-range';
            r.min = String(min);
            r.max = String(max);
            r.value = String(val);
            r.oninput = () => {
                const v = Number(r.value);
                lbl.textContent = `${labelPrefix} (${v}%)`;
                onInput(v);
            };
            row.append(lbl, r);
            card.appendChild(row);
        };
        makeRange(50, 130, PREFS.brightness, t('brightness'), (v) => {
            PREFS.brightness = v;
            savePrefs();
            updateChrome();
        });
        makeRange(70, 130, PREFS.contrast, t('contrast'), (v) => {
            PREFS.contrast = v;
            savePrefs();
            updateChrome();
        });

        const dsBtn = document.createElement('button');
        dsBtn.className = `cmd-set-toggle ${PREFS.dataSaver ? 'on' : ''}`;
        dsBtn.textContent = PREFS.dataSaver ? t('dsLabel') : t('hqLabel');
        dsBtn.onclick = () => {
            PREFS.dataSaver = !PREFS.dataSaver;
            savePrefs();
            rebuildSettingsCard();
            if (STATE.activeChapterId) {
                const curId = STATE.activeChapterId;
                STATE.activeChapterId = null;
                initChapter(curId);
            }
        };
        addRow(t('dataSaver'), dsBtn);

        const offsetBtn = document.createElement('button');
        offsetBtn.className = `cmd-set-toggle ${PREFS.spreadOffset ? 'on' : ''}`;
        offsetBtn.textContent = PREFS.spreadOffset ? t('on') : t('off');
        offsetBtn.onclick = () => {
            PREFS.mode = 'paged';
            PREFS.spread = true;
            PREFS.spreadOffset = !PREFS.spreadOffset;
            savePrefs();
            renderStage();
            rebuildSettingsCard();
        };
        addRow(t('spreadOffset'), offsetBtn);

        const cropBtn = document.createElement('button');
        cropBtn.className = `cmd-set-toggle ${PREFS.cropBorders ? 'on' : ''}`;
        cropBtn.textContent = PREFS.cropBorders ? t('on') : t('off');
        cropBtn.onclick = () => {
            PREFS.cropBorders = !PREFS.cropBorders;
            savePrefs();
            renderStage();
            rebuildSettingsCard();
        };
        addRow(t('cropBorders'), cropBtn);

        const gapBtn = document.createElement('button');
        gapBtn.className = `cmd-set-toggle ${PREFS.spreadGap > 0 ? 'on' : ''}`;
        gapBtn.textContent = `${PREFS.spreadGap}px`;
        gapBtn.onclick = () => {
            PREFS.spreadGap = PREFS.spreadGap === 0 ? 4 : 0;
            savePrefs();
            updateChrome();
            rebuildSettingsCard();
        };
        addRow(t('spreadGap'), gapBtn);

        const memBtn = document.createElement('button');
        memBtn.className = `cmd-set-toggle ${PREFS.seriesMemory ? 'on' : ''}`;
        memBtn.textContent = PREFS.seriesMemory ? t('on') : t('off');
        memBtn.onclick = () => {
            PREFS.seriesMemory = !PREFS.seriesMemory;
            savePrefs();
            rebuildSettingsCard();
        };
        addRow(t('seriesMemory'), memBtn);

        const kbHeader = document.createElement('div');
        kbHeader.className = 'cmd-set-section';
        kbHeader.textContent = t('keybindsHeader');
        card.appendChild(kbHeader);

        const bindableActions = [
            ['mode', t('pagedStrip')],
            ['spread', t('spreadMode')],
            ['fit', t('fitMode')],
            ['rtl', t('dirToggle')],
            ['crop', t('cropBorders')],
            ['zen', t('zenHud')],
            ['forum', t('forumThread')],
            ['settings', t('settings')],
            ['prevCh', t('prevCh')],
            ['nextCh', t('nextCh')]
        ];

        for (const [act, label] of bindableActions) {
            const btn = document.createElement('button');
            btn.className = 'cmd-bind-btn';
            btn.textContent = STATE.rebindingAction === act ? t('pressKey') : formatKeyBadge(PREFS.binds[act]);
            if (STATE.rebindingAction === act) btn.classList.add('listening');
            btn.onclick = () => {
                STATE.rebindingAction = act;
                rebuildSettingsCard();
            };
            addRow(label, btn);
        }

        const resetBtn = document.createElement('button');
        resetBtn.className = 'cmd-set-toggle';
        resetBtn.style.marginTop = '6px';
        resetBtn.textContent = t('resetDefaults');
        resetBtn.onclick = () => {
            Object.assign(PREFS, defaultPrefs, { binds: Object.assign({}, DEFAULT_BINDS) });
            savePrefs();
            renderStage();
            rebuildSettingsCard();
        };
        card.appendChild(resetBtn);
    }

    function buildChrome(root) {
        const topPill = document.createElement('div');
        topPill.id = 'cmd-top-pill';
        topPill.className = 'cmd-chrome';
        topPill.addEventListener('click', e => e.stopPropagation());

        const prevCh = document.createElement('button');
        prevCh.id = 'cmd-prev-ch';
        prevCh.className = 'cmd-nav-arrow';
        prevCh.appendChild(makeIcon(['M15 18l-6-6 6-6']));
        prevCh.onclick = () => navigateToChapter(STATE.prevChapterId);

        const chLabel = document.createElement('span');
        chLabel.id = 'cmd-ch-label';
        chLabel.textContent = t('loading');
        chLabel.onclick = () => toggleChapterDropdown();

        const nextCh = document.createElement('button');
        nextCh.id = 'cmd-next-ch';
        nextCh.className = 'cmd-nav-arrow';
        nextCh.appendChild(makeIcon(['M9 18l6-6-6-6']));
        nextCh.onclick = () => navigateToChapter(STATE.nextChapterId);

        topPill.append(prevCh, chLabel, nextCh);

        const chDropdown = document.createElement('div');
        chDropdown.id = 'cmd-ch-dropdown';
        chDropdown.addEventListener('click', e => e.stopPropagation());

        const dock = document.createElement('div');
        dock.id = 'cmd-side-dock';
        dock.className = 'cmd-chrome';
        dock.addEventListener('click', e => e.stopPropagation());

        const makeDockBtn = (id, title, iconPaths, onClick) => {
            const btn = document.createElement('button');
            btn.id = id;
            btn.className = 'cmd-dock-btn';
            btn.title = title;
            btn.appendChild(makeIcon(iconPaths));
            btn.onclick = onClick;
            return btn;
        };
        const makeSep = () => {
            const s = document.createElement('div');
            s.className = 'cmd-dock-sep';
            return s;
        };

        const btnHome = makeDockBtn('cmd-btn-home', `${t('backTitle')} (Esc)`, [
            'M3 10.5L12 3l9 7.5',
            'M5 9.5V19a1 1 0 001 1h12a1 1 0 001-1V9.5'
        ], exitToTitle);

        const btn2Page = makeDockBtn('cmd-btn-2page', t('spreadMode'), [
            'M2 5h8v14H2z',
            'M14 5h8v14h-8z'
        ], () => {
            PREFS.mode = 'paged';
            PREFS.spread = true;
            PREFS.fit = 'height';
            savePrefs();
            renderStage();
        });

        const btn1Page = makeDockBtn('cmd-btn-1page', t('pagedStrip'), [
            'M6 4h12v16H6z'
        ], () => {
            PREFS.mode = 'paged';
            PREFS.spread = false;
            savePrefs();
            renderStage();
        });

        const btnStrip = makeDockBtn('cmd-btn-strip', t('pagedStrip'), [
            'M6 3h12v5H6z',
            'M6 10h12v5H6z',
            'M6 17h12v4H6z'
        ], () => {
            PREFS.mode = 'strip';
            PREFS.spread = false;
            if (PREFS.fit === 'height') PREFS.fit = 'width';
            savePrefs();
            renderStage();
        });

        const btnFit = makeDockBtn('cmd-btn-fit', t('fitMode'), [
            'M8 3H5a2 2 0 00-2 2v3',
            'M21 8V5a2 2 0 00-2-2h-3',
            'M3 16v3a2 2 0 002 2h3',
            'M16 21h3a2 2 0 002-2v-3'
        ], () => {
            const order = ['height', 'width', 'original'];
            PREFS.fit = order[(order.indexOf(PREFS.fit) + 1) % order.length];
            savePrefs();
            renderStage();
        });

        const btnDir = makeDockBtn('cmd-btn-dir', t('dirToggle'), [
            'M5 9l-3 3 3 3',
            'M2 12h20',
            'M19 9l3 3-3 3'
        ], () => {
            PREFS.rtl = !PREFS.rtl;
            savePrefs();
            renderStage();
        });

        const btnForum = makeDockBtn('cmd-btn-forum', t('forumThread'), [
            'M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z'
        ], openForumThread);
        const forumBadge = document.createElement('span');
        forumBadge.id = 'cmd-forum-badge';
        forumBadge.className = 'cmd-dock-badge';
        forumBadge.style.display = 'none';
        btnForum.appendChild(forumBadge);

        const btnFs = makeDockBtn('cmd-btn-fs', t('fullscreen'), [
            'M4 9V4h5',
            'M20 9V4h-5',
            'M4 15v5h5',
            'M20 15v5h-5'
        ], () => {
            if (!document.fullscreenElement) root.requestFullscreen?.().catch(() => {});
            else document.exitFullscreen?.().catch(() => {});
        });

        const btnSettings = makeDockBtn('cmd-btn-settings', t('settings'), [
            'M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
            'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'
        ], () => toggleSettingsCard());

        const btnHelp = makeDockBtn('cmd-btn-help', t('shortcuts'), [
            'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0',
            'M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5',
            'M12 17h.01'
        ], () => toggleHelpCard());

        dock.append(
            btnHome,
            makeSep(),
            btn2Page,
            btn1Page,
            btnStrip,
            makeSep(),
            btnFit,
            btnDir,
            makeSep(),
            btnForum,
            btnFs,
            btnSettings,
            btnHelp
        );

        const zoomPill = document.createElement('div');
        zoomPill.id = 'cmd-zoom-pill';
        zoomPill.className = 'cmd-chrome';
        zoomPill.addEventListener('click', e => e.stopPropagation());

        const zoomOut = document.createElement('button');
        zoomOut.id = 'cmd-zoom-out';
        zoomOut.className = 'cmd-nav-arrow';
        zoomOut.appendChild(makeIcon(['M5 12h14']));
        zoomOut.onclick = () => setZoom(PREFS.zoom - 0.15);

        const zoomVal = document.createElement('span');
        zoomVal.id = 'cmd-zoom-val';
        zoomVal.textContent = `${PREFS.zoom}x`;
        zoomVal.onclick = () => setZoom(1);

        const zoomIn = document.createElement('button');
        zoomIn.id = 'cmd-zoom-in';
        zoomIn.className = 'cmd-nav-arrow';
        zoomIn.appendChild(makeIcon(['M12 5v14', 'M5 12h14']));
        zoomIn.onclick = () => setZoom(PREFS.zoom + 0.15);

        zoomPill.append(zoomOut, zoomVal, zoomIn);

        const barWrap = document.createElement('div');
        barWrap.id = 'cmd-read-bar-wrap';

        const barTrack = document.createElement('div');
        barTrack.id = 'cmd-read-bar-track';

        const barFill = document.createElement('div');
        barFill.id = 'cmd-read-bar-fill';

        const barTicks = document.createElement('div');
        barTicks.id = 'cmd-read-ticks';

        const barTooltip = document.createElement('div');
        barTooltip.id = 'cmd-read-tooltip';
        barTooltip.textContent = `${t('pageWord')} 1`;

        barTrack.append(barFill, barTicks);
        barWrap.append(barTooltip, barTrack);

        const getPageFromPointer = (clientX) => {
            if (STATE.pages.length === 0) return 0;
            let ratio = Math.max(0, Math.min(0.9999, clientX / window.innerWidth));
            if (PREFS.rtl) ratio = 1 - ratio;
            return Math.floor(ratio * STATE.pages.length);
        };

        barWrap.addEventListener('mousemove', (e) => {
            if (STATE.pages.length === 0) return;
            const targetIdx = getPageFromPointer(e.clientX);
            barTooltip.style.left = `${Math.max(36, Math.min(window.innerWidth - 36, e.clientX))}px`;
            barTooltip.textContent = `${t('pageWord')} ${targetIdx + 1} / ${STATE.pages.length}`;
            if (STATE.scrubbing) jumpToPage(targetIdx);
        });

        barWrap.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            STATE.scrubbing = true;
            jumpToPage(getPageFromPointer(e.clientX));
        });

        barWrap.addEventListener('click', (e) => e.stopPropagation());

        const helpCard = document.createElement('div');
        helpCard.id = 'cmd-help-card';
        helpCard.className = 'cmd-popover-card';
        helpCard.addEventListener('click', e => e.stopPropagation());

        const settingsCard = document.createElement('div');
        settingsCard.id = 'cmd-settings-card';
        settingsCard.className = 'cmd-popover-card';
        settingsCard.addEventListener('click', e => e.stopPropagation());

        const forumModal = document.createElement('div');
        forumModal.id = 'cmd-forum-modal';
        forumModal.addEventListener('click', e => e.stopPropagation());

        const forumHeader = document.createElement('div');
        forumHeader.className = 'cmd-forum-header';
        const forumTitle = document.createElement('span');
        forumTitle.id = 'cmd-forum-title';
        forumTitle.className = 'cmd-brand-title';
        forumTitle.textContent = t('forumThread');

        const forumActions = document.createElement('div');
        forumActions.className = 'cmd-forum-header-actions';
        const forumExt = document.createElement('a');
        forumExt.id = 'cmd-forum-ext';
        forumExt.className = 'cmd-forum-ext';
        forumExt.target = '_blank';
        forumExt.rel = 'noopener noreferrer';
        forumExt.textContent = t('openExternal');

        const forumClose = document.createElement('button');
        forumClose.className = 'cmd-forum-close';
        forumClose.textContent = '×';
        forumClose.onclick = () => {
            STATE.forumOpen = false;
            forumModal.classList.remove('open');
            updateChrome();
        };

        forumActions.append(forumExt, forumClose);
        forumHeader.append(forumTitle, forumActions);

        const forumFrame = document.createElement('iframe');
        forumFrame.id = 'cmd-forum-frame';
        forumFrame.setAttribute('loading', 'lazy');

        forumModal.append(forumHeader, forumFrame);

        root.append(topPill, dock, zoomPill, barWrap, chDropdown, helpCard, settingsCard, forumModal);
    }

    function cleanupViewer(keepUi = false) {
        STATE.preloadAbort = true;
        STATE.imgPool.clear();
        STATE.stripEls = [];
        STATE.dims.clear();
        STATE.cropInsets.clear();
        for (const url of STATE.blobUrls) {
            URL.revokeObjectURL(url);
        }
        STATE.blobUrls.clear();
        STATE.pages = [];
        STATE.chapterHash = null;
        STATE.atHomeFetchedAt = 0;
        STATE.atHomeRefreshPromise = null;
        STATE.activeChapterId = null;
        STATE.prevChapterId = null;
        STATE.nextChapterId = null;
        STATE.forumThreadId = null;
        STATE.forumReplies = null;
        STATE.forumLoadedUrl = null;
        const frame = document.getElementById('cmd-forum-frame');
        if (frame) frame.src = 'about:blank';
        STATE.lastRenderedPage = -1;
        closeAllPopovers();
        const chLabel = document.getElementById('cmd-ch-label');
        if (chLabel) delete chLabel.dataset.external;
        if (!keepUi) {
            document.documentElement.classList.remove('clean-md-lock');
            const root = document.getElementById('clean-md-root');
            if (root) root.remove();
        }
    }

    function navigateToChapter(chapterId) {
        if (!chapterId) return;
        if (STATE.mangaId && STATE.activeChapterId) {
            markChapterAsRead(STATE.mangaId, STATE.activeChapterId);
        }
        const target = `/chapter/${chapterId}`;
        history.pushState({}, '', target);
        initChapter(chapterId);
    }

    function applyAdjacentFromList(deduped, currentChapterId) {
        STATE.feedItems = deduped;
        const idx = deduped.findIndex(c => c.id === currentChapterId);
        if (idx !== -1) {
            STATE.prevChapterId = idx > 0 ? deduped[idx - 1].id : null;
            STATE.nextChapterId = idx < deduped.length - 1 ? deduped[idx + 1].id : null;
            updateChrome();
            if (STATE.nextChapterId && STATE.pages.length <= 2) {
                prefetchNextChapter(STATE.nextChapterId);
            }
        }
    }

    async function loadAdjacentChapters(mangaId, currentChapterId, lang) {
        if (!mangaId) return;
        const fallbackList = PREFS.fallbackLangs
            .split(',')
            .map(s => s.trim().toLowerCase())
            .filter(Boolean);
        const langPriority = Array.from(new Set([lang.toLowerCase(), ...fallbackList]));
        const cacheKey = `${mangaId}:${langPriority.join(',')}`;

        if (STATE.feedCache.has(cacheKey)) {
            const cached = STATE.feedCache.get(cacheKey);
            STATE.allUploadsByCh = cached.uploadsMap;
            applyAdjacentFromList(cached.deduped, currentChapterId);
            return;
        }

        try {
            const langParams = langPriority.map(l => `translatedLanguage[]=${encodeURIComponent(l)}`).join('&');
            const limit = 500;
            let offset = 0;
            let total = Infinity;
            const allItems = [];

            while (offset < total) {
                const feedUrl = `${API_BASE}/manga/${mangaId}/feed?${langParams}&includes[]=scanlation_group&order[volume]=asc&order[chapter]=asc&limit=${limit}&offset=${offset}&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic`;
                const feedRes = await gmApiGet(feedUrl);
                if (STATE.activeChapterId !== currentChapterId) return;

                const batch = feedRes?.data || [];
                allItems.push(...batch);
                total = typeof feedRes?.total === 'number' ? feedRes.total : allItems.length;
                if (batch.length < limit) break;
                offset += limit;
            }

            allItems.sort((a, b) => {
                const ca = a.attributes?.chapter;
                const cb = b.attributes?.chapter;
                if (ca == null && cb == null) return 0;
                if (ca == null) return 1;
                if (cb == null) return -1;
                const na = parseFloat(ca);
                const nb = parseFloat(cb);
                if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
                return String(ca).localeCompare(String(cb), undefined, { numeric: true });
            });

            const uploadsMap = new Map();
            const deduped = [];
            const seenCh = new Map();

            const langRank = (item) => {
                const l = (item.attributes?.translatedLanguage || '').toLowerCase();
                const r = langPriority.indexOf(l);
                return r === -1 ? 999 : r;
            };

            for (const item of allItems) {
                const chKey = item.attributes?.chapter != null ? `ch:${item.attributes.chapter}` : `id:${item.id}`;
                if (!uploadsMap.has(chKey)) uploadsMap.set(chKey, []);
                uploadsMap.get(chKey).push(item);

                if (item.id === currentChapterId) {
                    if (seenCh.has(chKey)) deduped[seenCh.get(chKey)] = item;
                    else { seenCh.set(chKey, deduped.length); deduped.push(item); }
                } else if (!seenCh.has(chKey)) {
                    seenCh.set(chKey, deduped.length);
                    deduped.push(item);
                } else {
                    const existingIdx = seenCh.get(chKey);
                    const existingItem = deduped[existingIdx];
                    if (existingItem.id !== currentChapterId && langRank(item) < langRank(existingItem)) {
                        deduped[existingIdx] = item;
                    }
                }
            }

            STATE.allUploadsByCh = uploadsMap;
            STATE.feedCache.set(cacheKey, { deduped, uploadsMap });
            applyAdjacentFromList(deduped, currentChapterId);
        } catch (_) {}
    }

    async function initChapter(chapterId) {
        if (STATE.activeChapterId === chapterId) return;
        if (!document.body) {
            window.addEventListener('DOMContentLoaded', () => initChapter(chapterId), { once: true });
            return;
        }

        const prevMangaId = STATE.mangaId;
        const prevLang = STATE.lang;
        const existingRoot = document.getElementById('clean-md-root');

        cleanupViewer(Boolean(existingRoot));
        STATE.activeChapterId = chapterId;
        STATE.mangaId = prevMangaId;
        STATE.lang = prevLang;
        STATE.currentPage = 0;

        injectStyles();
        startThemeObserver();
        document.documentElement.classList.add('clean-md-lock');

        let root = existingRoot;
        if (!root) {
            root = document.createElement('div');
            root.id = 'clean-md-root';
            root.tabIndex = -1;
            const progress = document.createElement('div');
            progress.id = 'clean-md-progress';
            const stage = document.createElement('div');
            stage.id = 'clean-md-stage';
            root.append(progress, stage);
            buildChrome(root);
            document.body.appendChild(root);

            stage.addEventListener('click', (e) => {
                if (STATE.helpOpen || STATE.settingsOpen || STATE.chMenuOpen || STATE.forumOpen) {
                    closeAllPopovers();
                    updateChrome();
                    return;
                }
                if (e.button !== 0 || PREFS.mode !== 'paged') return;
                const ratio = e.clientX / window.innerWidth;
                if (PREFS.rtl) {
                    if (ratio <= 0.5) stepPaged(1);
                    else stepPaged(-1);
                } else {
                    if (ratio > 0.5) stepPaged(1);
                    else stepPaged(-1);
                }
            });

            root.addEventListener('mousemove', wakeHud, { passive: true });

            root.addEventListener('scroll', () => {
                if (PREFS.mode !== 'strip' || STATE.pages.length === 0 || STATE.scrollTicking) return;
                STATE.scrollTicking = true;
                requestAnimationFrame(() => {
                    STATE.scrollTicking = false;
                    const imgs = STATE.stripEls;
                    const atBottom = Math.ceil(root.scrollTop + root.clientHeight) >= root.scrollHeight - 8;
                    if (atBottom) {
                        if (STATE.currentPage !== STATE.pages.length - 1) {
                            STATE.currentPage = STATE.pages.length - 1;
                            updateChrome();
                            onPageProgress(STATE.currentPage);
                        }
                        return;
                    }
                    const mid = window.innerHeight * 0.4;
                    for (let i = 0; i < imgs.length; i++) {
                        const rect = imgs[i].getBoundingClientRect();
                        if (rect.top <= mid && rect.bottom >= mid) {
                            if (STATE.currentPage !== i) {
                                STATE.currentPage = i;
                                updateChrome();
                                onPageProgress(i);
                            }
                            break;
                        }
                    }
                });
            }, { passive: true });
        }

        root.focus({ preventScroll: true });
        wakeHud();
        updateChrome();
        loadChapterForumStats(chapterId);

        if (
            STATE.nextChapterPrefetch &&
            STATE.nextChapterPrefetch.chapterId === chapterId &&
            STATE.nextChapterPrefetch.pages &&
            (Date.now() - STATE.nextChapterPrefetch.fetchedAt < AT_HOME_TTL_MS)
        ) {
            const pre = STATE.nextChapterPrefetch;
            STATE.nextChapterPrefetch = null;
            STATE.pages = pre.pages;
            STATE.atHomeFetchedAt = pre.fetchedAt;
            STATE.chapterNum = pre.chapterNum;
            loadAdjacentChapters(STATE.mangaId, chapterId, STATE.lang);
            renderStage();
            startFullChapterPreload(chapterId, 0);
            return;
        }
        STATE.nextChapterPrefetch = null;

        try {
            const [metaRes, atHomeRes] = await Promise.all([
                gmApiGet(`${API_BASE}/chapter/${chapterId}?includes[]=scanlation_group`).catch(() => null),
                gmApiGet(`${API_BASE}/at-home/server/${chapterId}`).catch(() => null)
            ]);

            if (STATE.activeChapterId !== chapterId) return;

            const attrs = metaRes?.data?.attributes;
            const extUrl = attrs?.externalUrl;
            if (metaRes) {
                const relManga = metaRes.data?.relationships?.find(r => r.type === 'manga');
                const relGroup = metaRes.data?.relationships?.find(r => r.type === 'scanlation_group');
                const newMangaId = relManga?.id || STATE.mangaId;
                if (newMangaId && newMangaId !== prevMangaId) {
                    applySeriesOverrides(newMangaId);
                    syncReadMarkersFromApi(newMangaId);
                }
                STATE.mangaId = newMangaId;
                STATE.groupName = relGroup?.attributes?.name || null;
                STATE.chapterNum = attrs?.chapter || 'Oneshot';
                STATE.chapterTitle = attrs?.title || null;
                STATE.lang = attrs?.translatedLanguage || STATE.lang || 'en';
                loadAdjacentChapters(STATE.mangaId, chapterId, STATE.lang);
            }

            const baseUrl = atHomeRes?.baseUrl;
            const chapter = atHomeRes?.chapter;
            const files = (PREFS.dataSaver && chapter?.dataSaver?.length) ? chapter.dataSaver : chapter?.data;
            const folder = (PREFS.dataSaver && chapter?.dataSaver?.length) ? 'data-saver' : 'data';

            if (!files?.length) {
                const chLabel = document.getElementById('cmd-ch-label');
                if (chLabel) {
                    if (extUrl) {
                        chLabel.dataset.external = '1';
                        chLabel.replaceChildren();
                        const prefix = document.createTextNode(`Ch.${STATE.chapterNum ?? '?'} / `);
                        const link = document.createElement('a');
                        link.className = 'cmd-ext-link';
                        link.href = extUrl;
                        link.target = '_blank';
                        link.rel = 'noopener noreferrer';
                        link.textContent = t('extCh');
                        chLabel.append(prefix, link);
                    } else {
                        chLabel.textContent = t('emptyCh');
                    }
                }
                return;
            }

            STATE.chapterHash = chapter.hash;
            STATE.atHomeFetchedAt = Date.now();
            STATE.pages = files.map(file => `${baseUrl}/${folder}/${chapter.hash}/${file}`);
            renderStage();
            startFullChapterPreload(chapterId, 0);
        } catch (err) {
            if (STATE.activeChapterId === chapterId) {
                const chLabel = document.getElementById('cmd-ch-label');
                if (chLabel) chLabel.textContent = `Err: ${err.message}`;
            }
        }
    }

    function matchBind(e, bindKey) {
        if (!bindKey) return false;
        if (bindKey.length === 1) return e.key.toLowerCase() === bindKey.toLowerCase();
        return e.key === bindKey;
    }

    function handleKeydown(e) {
        const root = document.getElementById('clean-md-root');
        if (!STATE.activeChapterId || !root) return;

        if (STATE.rebindingAction) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (e.key !== 'Escape') {
                PREFS.binds[STATE.rebindingAction] = e.key;
                savePrefs();
            }
            STATE.rebindingAction = null;
            rebuildSettingsCard();
            updateChrome();
            return;
        }

        if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

        const stop = () => {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
        };

        if (e.key === 'Escape') {
            stop();
            if (STATE.helpOpen || STATE.settingsOpen || STATE.chMenuOpen || STATE.forumOpen) {
                closeAllPopovers();
                updateChrome();
            } else if (STATE.zenMode) {
                STATE.zenMode = false;
                updateChrome();
            } else {
                exitToTitle();
            }
            return;
        }
        if (e.key === '?') {
            stop();
            toggleHelpCard();
            return;
        }
        if (matchBind(e, PREFS.binds.settings)) {
            stop();
            toggleSettingsCard();
            return;
        }
        if (matchBind(e, PREFS.binds.zen)) {
            stop();
            STATE.zenMode = !STATE.zenMode;
            if (STATE.zenMode) closeAllPopovers();
            updateChrome();
            return;
        }
        if (matchBind(e, PREFS.binds.forum)) {
            stop();
            openForumThread();
            return;
        }
        if (matchBind(e, PREFS.binds.crop)) {
            stop();
            PREFS.cropBorders = !PREFS.cropBorders;
            savePrefs();
            renderStage();
            if (STATE.settingsOpen) rebuildSettingsCard();
            return;
        }
        if (matchBind(e, PREFS.binds.mode)) {
            stop();
            PREFS.mode = PREFS.mode === 'strip' ? 'paged' : 'strip';
            if (PREFS.mode === 'strip') PREFS.spread = false;
            savePrefs();
            renderStage();
            return;
        }
        if (matchBind(e, PREFS.binds.spread)) {
            stop();
            if (e.shiftKey) {
                PREFS.mode = 'paged';
                PREFS.spread = true;
                PREFS.spreadOffset = !PREFS.spreadOffset;
                if (STATE.settingsOpen) rebuildSettingsCard();
            } else {
                PREFS.mode = 'paged';
                PREFS.spread = !PREFS.spread;
                if (PREFS.spread) PREFS.fit = 'height';
            }
            savePrefs();
            renderStage();
            return;
        }
        if (matchBind(e, PREFS.binds.fit)) {
            stop();
            const order = ['height', 'width', 'original'];
            PREFS.fit = order[(order.indexOf(PREFS.fit) + 1) % order.length];
            savePrefs();
            renderStage();
            return;
        }
        if (matchBind(e, PREFS.binds.rtl)) {
            stop();
            PREFS.rtl = !PREFS.rtl;
            savePrefs();
            renderStage();
            return;
        }
        if (matchBind(e, PREFS.binds.prevCh) || e.key.toLowerCase() === 'p') {
            stop();
            if (STATE.prevChapterId) navigateToChapter(STATE.prevChapterId);
            return;
        }
        if (matchBind(e, PREFS.binds.nextCh) || e.key.toLowerCase() === 'n') {
            stop();
            if (STATE.nextChapterId) navigateToChapter(STATE.nextChapterId);
            return;
        }
        if (e.key === '=' || e.key === '+') {
            stop();
            setZoom(PREFS.zoom + 0.15);
            return;
        }
        if (e.key === '-') {
            stop();
            setZoom(PREFS.zoom - 0.15);
            return;
        }
        if (e.key === '0') {
            stop();
            setZoom(1);
            return;
        }

        if (e.key === 'ArrowDown') {
            stop();
            root.scrollBy({ top: window.innerHeight * 0.45, behavior: 'smooth' });
            return;
        }
        if (e.key === 'ArrowUp') {
            stop();
            root.scrollBy({ top: -window.innerHeight * 0.45, behavior: 'smooth' });
            return;
        }

        if (PREFS.mode === 'paged') {
            if (matchBind(e, PREFS.binds.nextPage) || e.key.toLowerCase() === 'd') {
                stop();
                stepPaged(PREFS.rtl ? -1 : 1);
            } else if (matchBind(e, PREFS.binds.prevPage) || e.key.toLowerCase() === 'a') {
                stop();
                stepPaged(PREFS.rtl ? 1 : -1);
            } else if (e.key === ' ') {
                stop();
                stepPaged(e.shiftKey ? -1 : 1);
            }
        } else if (PREFS.mode === 'strip' && e.key === ' ') {
            stop();
            root.scrollBy({ top: (e.shiftKey ? -1 : 1) * window.innerHeight * 0.85, behavior: 'smooth' });
        }
    }

    function checkRoute(pathname = location.pathname) {
        const match = pathname.match(/^\/chapter\/([0-9a-f-]{36})/i);
        if (match) {
            if (STATE.activeChapterId !== match[1]) initChapter(match[1]);
        } else if (STATE.activeChapterId) {
            cleanupViewer(false);
        }
    }

    if (window.navigation) {
        window.navigation.addEventListener('navigate', (e) => {
            const url = new URL(e.destination.url);
            checkRoute(url.pathname);
        });
    }
    const origPush = history.pushState;
    history.pushState = function (...args) {
        origPush.apply(this, args);
        checkRoute();
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
        origReplace.apply(this, args);
        checkRoute();
    };

    window.addEventListener('mouseup', () => {
        if (STATE.scrubbing) {
            STATE.scrubbing = false;
            wakeHud();
        }
    });
    window.addEventListener('popstate', () => checkRoute());
    window.addEventListener('keydown', handleKeydown, { capture: true });
    checkRoute();
})();
