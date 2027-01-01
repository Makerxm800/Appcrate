// Appcrate catalog — popular, useful web apps that can run as desktop apps.
// drm:true means the service uses Widevine/DRM for playback; the system
// browser engine in Appcrate does not ship Widevine, so video/music playback
// there may be refused by the service. We label that honestly in the UI.
(function (root, factory) {
  const data = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  root.AppcrateCatalog = data;
})(typeof self !== 'undefined' ? self : this, function () {
  const CATEGORIES = [
    'Video', 'AI', 'Chat & Social', 'Mail & Productivity',
    'Music', 'News & Reading', 'Shopping & More',
  ];
  // [id, name, url, category, description, drm?]
  const ROWS = [
    ['youtube', 'YouTube', 'https://www.youtube.com', 'Video', 'Watch videos, shorts and live streams'],
    ['youtube-music', 'YouTube Music', 'https://music.youtube.com', 'Video', 'Music videos and songs from YouTube'],
    ['twitch', 'Twitch', 'https://www.twitch.tv', 'Video', 'Live streams and gaming'],
    ['netflix', 'Netflix', 'https://www.netflix.com', 'Video', 'Movies and TV shows', true],
    ['disney-plus', 'Disney+', 'https://www.disneyplus.com', 'Video', 'Disney, Pixar, Marvel and Star Wars', true],
    ['prime-video', 'Prime Video', 'https://www.primevideo.com', 'Video', 'Amazon movies and TV shows', true],
    ['vimeo', 'Vimeo', 'https://vimeo.com', 'Video', 'Creator videos in high quality'],
    ['dailymotion', 'Dailymotion', 'https://www.dailymotion.com', 'Video', 'Videos from around the world'],
    ['crunchyroll', 'Crunchyroll', 'https://www.crunchyroll.com', 'Video', 'Anime streaming', true],

    ['chatgpt', 'ChatGPT', 'https://chatgpt.com', 'AI', 'OpenAI assistant for chat and writing'],
    ['claude', 'Claude', 'https://claude.ai', 'AI', 'Anthropic assistant for chat and coding'],
    ['gemini', 'Gemini', 'https://gemini.google.com', 'AI', 'Google AI assistant'],
    ['grok', 'Grok', 'https://grok.com', 'AI', 'xAI assistant'],
    ['copilot', 'Copilot', 'https://copilot.microsoft.com', 'AI', 'Microsoft AI assistant'],
    ['perplexity', 'Perplexity', 'https://www.perplexity.ai', 'AI', 'AI answers with sources'],
    ['deepseek', 'DeepSeek', 'https://chat.deepseek.com', 'AI', 'DeepSeek AI chat'],
    ['meta-ai', 'Meta AI', 'https://www.meta.ai', 'AI', 'Meta AI assistant'],
    ['lumo', 'Lumo', 'https://lumo.proton.me', 'AI', 'Proton private AI assistant'],
    ['hugging-face', 'Hugging Face', 'https://huggingface.co/chat', 'AI', 'Open models and AI chat'],
    ['poe', 'Poe', 'https://poe.com', 'AI', 'Many AI models in one place'],
    ['le-chat', 'Le Chat', 'https://chat.mistral.ai', 'AI', 'Mistral AI assistant'],
    ['character-ai', 'Character.AI', 'https://character.ai', 'AI', 'Chat with AI characters'],

    ['discord', 'Discord', 'https://discord.com/app', 'Chat & Social', 'Communities, voice and chat'],
    ['whatsapp', 'WhatsApp Web', 'https://web.whatsapp.com', 'Chat & Social', 'WhatsApp messages on desktop'],
    ['telegram', 'Telegram Web', 'https://web.telegram.org', 'Chat & Social', 'Telegram messages and channels'],
    ['messenger', 'Messenger', 'https://www.messenger.com', 'Chat & Social', 'Facebook Messenger chats'],
    ['instagram', 'Instagram', 'https://www.instagram.com', 'Chat & Social', 'Photos, reels and messages'],
    ['x', 'X', 'https://x.com', 'Chat & Social', 'Posts and live conversation'],
    ['reddit', 'Reddit', 'https://www.reddit.com', 'Chat & Social', 'Communities and discussion'],
    ['facebook', 'Facebook', 'https://www.facebook.com', 'Chat & Social', 'Feed, groups and pages'],
    ['tiktok', 'TikTok', 'https://www.tiktok.com', 'Chat & Social', 'Short videos'],
    ['snapchat', 'Snapchat Web', 'https://web.snapchat.com', 'Chat & Social', 'Snapchat chat on desktop'],
    ['pinterest', 'Pinterest', 'https://www.pinterest.com', 'Chat & Social', 'Ideas and inspiration boards'],
    ['slack', 'Slack', 'https://app.slack.com', 'Chat & Social', 'Team chat and channels'],
    ['teams', 'Microsoft Teams', 'https://teams.microsoft.com', 'Chat & Social', 'Meetings and team chat'],
    ['zoom', 'Zoom Web', 'https://app.zoom.us/wc/home', 'Chat & Social', 'Join Zoom meetings in a window'],
    ['google-meet', 'Google Meet', 'https://meet.google.com', 'Chat & Social', 'Video meetings'],

    ['gmail', 'Gmail', 'https://mail.google.com', 'Mail & Productivity', 'Google mail'],
    ['outlook', 'Outlook', 'https://outlook.live.com/mail', 'Mail & Productivity', 'Microsoft mail and calendar'],
    ['google-drive', 'Google Drive', 'https://drive.google.com', 'Mail & Productivity', 'Files in Google cloud storage'],
    ['google-docs', 'Google Docs', 'https://docs.google.com', 'Mail & Productivity', 'Documents, sheets and slides'],
    ['google-calendar', 'Google Calendar', 'https://calendar.google.com', 'Mail & Productivity', 'Calendar and events'],
    ['notion', 'Notion', 'https://www.notion.so', 'Mail & Productivity', 'Notes, docs and projects'],
    ['trello', 'Trello', 'https://trello.com', 'Mail & Productivity', 'Boards and task cards'],
    ['todoist', 'Todoist', 'https://app.todoist.com', 'Mail & Productivity', 'To-do lists and tasks'],
    ['github', 'GitHub', 'https://github.com', 'Mail & Productivity', 'Code, repos and pull requests'],
    ['gitlab', 'GitLab', 'https://gitlab.com', 'Mail & Productivity', 'Git hosting and CI'],
    ['figma', 'Figma', 'https://www.figma.com', 'Mail & Productivity', 'Interface design'],
    ['canva', 'Canva', 'https://www.canva.com', 'Mail & Productivity', 'Designs, posters and social posts'],
    ['microsoft-365', 'Microsoft 365', 'https://www.microsoft365.com', 'Mail & Productivity', 'Word, Excel and PowerPoint online'],
    ['dropbox', 'Dropbox', 'https://www.dropbox.com', 'Mail & Productivity', 'Cloud files and sharing'],

    ['spotify', 'Spotify', 'https://open.spotify.com', 'Music', 'Music and podcasts', true],
    ['apple-music', 'Apple Music', 'https://music.apple.com', 'Music', 'Apple music streaming', true],
    ['soundcloud', 'SoundCloud', 'https://soundcloud.com', 'Music', 'Independent music and mixes'],
    ['deezer', 'Deezer', 'https://www.deezer.com', 'Music', 'Music streaming', true],
    ['amazon-music', 'Amazon Music', 'https://music.amazon.com', 'Music', 'Amazon music streaming', true],
    ['tidal', 'Tidal', 'https://tidal.com', 'Music', 'High-quality music streaming', true],

    ['wikipedia', 'Wikipedia', 'https://www.wikipedia.org', 'News & Reading', 'The free encyclopedia'],
    ['medium', 'Medium', 'https://medium.com', 'News & Reading', 'Stories and articles'],
    ['hacker-news', 'Hacker News', 'https://news.ycombinator.com', 'News & Reading', 'Tech news and discussion'],
    ['bbc-news', 'BBC News', 'https://www.bbc.com/news', 'News & Reading', 'World news from the BBC'],
    ['the-verge', 'The Verge', 'https://www.theverge.com', 'News & Reading', 'Technology news'],

    ['amazon', 'Amazon', 'https://www.amazon.com', 'Shopping & More', 'Shopping and orders'],
    ['ebay', 'eBay', 'https://www.ebay.com', 'Shopping & More', 'Auctions and marketplace'],
    ['aliexpress', 'AliExpress', 'https://www.aliexpress.com', 'Shopping & More', 'Global marketplace deals'],
    ['temu', 'Temu', 'https://www.temu.com', 'Shopping & More', 'Discount shopping'],
    ['google-maps', 'Google Maps', 'https://maps.google.com', 'Shopping & More', 'Maps, places and directions'],
    ['google-translate', 'Google Translate', 'https://translate.google.com', 'Shopping & More', 'Translate text and pages'],
    ['weather', 'Weather', 'https://weather.com', 'Shopping & More', 'Forecasts and radar'],
    ['booking', 'Booking.com', 'https://www.booking.com', 'Shopping & More', 'Hotels and stays'],
    ['airbnb', 'Airbnb', 'https://www.airbnb.com', 'Shopping & More', 'Homes and experiences'],
  ];
  const APPS = ROWS.map(([id, name, url, category, description, drm]) => ({
    id, name, url, category, description, drm: !!drm,
  }));
  // "Most popular apps" ranking — the order people actually reach for.
  const POPULAR = [
    'youtube', 'chatgpt', 'gmail', 'gemini', 'instagram', 'tiktok', 'whatsapp',
    'facebook', 'discord', 'spotify', 'netflix', 'x', 'reddit', 'telegram',
    'google-drive', 'notion', 'github', 'twitch', 'amazon', 'claude',
    'messenger', 'google-maps', 'outlook', 'pinterest', 'zoom', 'google-calendar',
    'google-docs', 'canva', 'perplexity', 'grok', 'twitch', 'soundcloud',
    'wikipedia', 'ebay', 'figma', 'slack', 'teams', 'copilot', 'deepseek',
    'meta-ai', 'lumo', 'hugging-face', 'poe', 'le-chat', 'youtube-music',
    'disney-plus', 'prime-video', 'vimeo', 'dailymotion', 'snapchat',
    'google-meet', 'trello', 'todoist', 'gitlab', 'microsoft-365', 'dropbox',
    'apple-music', 'deezer', 'amazon-music', 'medium', 'hacker-news',
    'aliexpress', 'temu', 'google-translate', 'weather', 'booking', 'airbnb',
    'crunchyroll', 'tidal', 'bbc-news', 'the-verge', 'character-ai',
  ].filter((id, i, arr) => arr.indexOf(id) === i);
  return { CATEGORIES, APPS, POPULAR };
});
