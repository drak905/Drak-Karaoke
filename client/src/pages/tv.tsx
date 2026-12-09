import { useEffect, useRef, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { Play, Pause, SkipForward, Music, Users, Star, Smartphone, Monitor } from "lucide-react";
import type { Room, QueueItem, ConnectedDevice } from "@shared/schema";
import { useLanguage } from "@/lib/useLanguage";
import { QRCodeCanvas } from "qrcode.react";

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

export default function TVPage() {
  const { toast } = useToast();
  const { language, toggleLanguage, t } = useLanguage();
  const [room, setRoom] = useState<Room | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentVideoId, setCurrentVideoId] = useState<string | null>(null);
  const [currentTitle, setCurrentTitle] = useState<string | null>(null);
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const [showScore, setShowScore] = useState(false);
  const [currentScore, setCurrentScore] = useState(0);
  
  const wsRef = useRef<WebSocket | null>(null);
  const playerRef = useRef<any>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const applauseRef = useRef<HTMLAudioElement | null>(null);
  const scoreInProgressRef = useRef(false);
  const roomCodeRef = useRef<string | null>(null);
  const isPlayingRef = useRef(false);
  const currentVideoIdRef = useRef<string | null>(null);
  const playerReadyRef = useRef(false);
  const unmountedRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tRef = useRef(t);

  isPlayingRef.current = isPlaying;
  currentVideoIdRef.current = currentVideoId;
  tRef.current = t;

  useEffect(() => {
    document.documentElement.classList.add("dark");
    return () => {
      document.documentElement.classList.remove("dark");
    };
  }, []);

  useEffect(() => {
    if (window.YT && window.YT.Player) {
      setYtReady(true);
      return;
    }

    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    const firstScriptTag = document.getElementsByTagName("script")[0];
    firstScriptTag.parentNode?.insertBefore(tag, firstScriptTag);

    window.onYouTubeIframeAPIReady = () => {
      setYtReady(true);
    };

    return () => {
      window.onYouTubeIframeAPIReady = () => {};
    };
  }, []);

  useEffect(() => {
    if (!ytReady) return;

    if (!currentVideoId) {
      if (playerRef.current) {
        playerReadyRef.current = false;
        try {
          playerRef.current.destroy();
        } catch (e) {}
        playerRef.current = null;
      }
      return;
    }

    if (!playerContainerRef.current) return;

    if (playerRef.current) {
      if (playerReadyRef.current) {
        try {
          playerRef.current.loadVideoById(currentVideoId);
          if (isPlayingRef.current) {
            playerRef.current.playVideo();
          }
        } catch (e) {}
      }
      return;
    }

    const initialVideoId = currentVideoId;
    playerReadyRef.current = false;
    playerRef.current = new window.YT.Player("youtube-player", {
      videoId: initialVideoId,
      playerVars: {
        autoplay: 1,
        controls: 1,
        enablejsapi: 1,
        playsinline: 1,
        origin: window.location.origin,
        modestbranding: 1,
        rel: 0,
      },
      events: {
        onReady: (event: any) => {
          playerReadyRef.current = true;
          const latestVideoId = currentVideoIdRef.current;
          if (latestVideoId && latestVideoId !== initialVideoId) {
            event.target.loadVideoById?.(latestVideoId);
          }
          if (isPlayingRef.current) {
            event.target.playVideo?.();
          }
        },
        onStateChange: (event: any) => {
          if (event.data === window.YT?.PlayerState?.ENDED) {
            handleVideoEnd();
          }
        },
        onError: (event: any) => {
          console.error("YouTube player error:", event?.data);
          toast({
            title: tRef.current.error,
            description: `YouTube playback error (code ${event?.data ?? "unknown"}). Try skipping or selecting another video.`,
            variant: "destructive",
          });
        },
      },
    });
  }, [ytReady, currentVideoId, toast]);

  useEffect(() => {
    if (!playerRef.current || !playerReadyRef.current) return;

    if (isPlaying) {
      playerRef.current.playVideo?.();
    } else {
      playerRef.current.pauseVideo?.();
    }
  }, [isPlaying]);

  const clearSocketTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const connectWebSocket = useCallback((roomCode: string) => {
    const normalizedCode = roomCode.toUpperCase();
    roomCodeRef.current = normalizedCode;
    clearSocketTimers();

    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      try {
        wsRef.current.close();
      } catch (e) {}
      wsRef.current = null;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join_room", roomCode: normalizedCode, deviceName: "TV", deviceType: "tv" }));
      heartbeatTimerRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 25000);
    };

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);

      switch (message.type) {
        case "pong":
          break;

        case "room_state":
          setRoom(message.room);
          setQueue(message.queue);
          setDevices(message.devices || []);
          setIsPlaying(message.room.isPlaying || false);
          setCurrentVideoId(message.room.currentVideoId);
          setCurrentTitle(message.room.currentVideoTitle);
          break;

        case "queue_updated":
          setQueue(message.queue);
          break;

        case "song_added":
          toast({
            title: tRef.current.addedToQueue,
            description: message.song.title,
            className: "bg-success text-success-foreground border-success",
            duration: 5000,
          });
          break;

        case "playback_state":
          setIsPlaying(message.isPlaying);
          break;

        case "current_song":
          setCurrentVideoId(message.videoId);
          setCurrentTitle(message.title);
          break;

        case "device_joined":
          setDevices(prev => [...prev, message.device]);
          toast({
            title: `${message.device.name} ${tRef.current.deviceJoined}`,
            className: "bg-success text-success-foreground border-success",
            duration: 3000,
          });
          break;

        case "device_left":
          setDevices(prev => prev.filter(d => d.id !== message.deviceId));
          toast({
            title: `${message.deviceName} ${tRef.current.deviceLeft}`,
            duration: 3000,
          });
          break;

        case "devices_updated":
          setDevices(message.devices);
          break;
      }
    };

    ws.onerror = () => {
      console.error("TV WebSocket error");
    };

    ws.onclose = () => {
      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
      if (!unmountedRef.current && roomCodeRef.current) {
        reconnectTimerRef.current = setTimeout(() => {
          if (!unmountedRef.current && roomCodeRef.current) {
            connectWebSocket(roomCodeRef.current);
          }
        }, 2000);
      }
    };

    return ws;
  }, [clearSocketTimers, toast]);

  const createRoom = async () => {
    setIsCreatingRoom(true);
    try {
      const response = await fetch("/api/rooms", { method: "POST" });
      const newRoom = await response.json();
      setRoom(newRoom);
      connectWebSocket(newRoom.code);
    } catch (error) {
      toast({
        title: t.error,
        description: t.failedToCreateRoom,
        variant: "destructive",
      });
    } finally {
      setIsCreatingRoom(false);
    }
  };

  const handlePlayPause = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    try {
      wsRef.current.send(JSON.stringify({ type: isPlaying ? "pause" : "play" }));
    } catch (e) {}
  };

  const handleSkip = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    try {
      wsRef.current.send(JSON.stringify({ type: "skip_song" }));
    } catch (e) {}
  };

  const handleVideoEnd = () => {
    if (scoreInProgressRef.current) return;
    scoreInProgressRef.current = true;
    
    const score = Math.floor(Math.random() * 51) + 50;
    setCurrentScore(score);
    setShowScore(true);
    
    if (applauseRef.current) {
      applauseRef.current.currentTime = 0;
      applauseRef.current.play().catch(() => {});
    }
    
    setTimeout(() => {
      setShowScore(false);
      scoreInProgressRef.current = false;
      handleSkip();
    }, 4000);
  };

  useEffect(() => {
    unmountedRef.current = false;

    const handleResume = () => {
      const code = roomCodeRef.current;
      const ws = wsRef.current;
      if (
        code &&
        (!ws ||
          ws.readyState === WebSocket.CLOSED ||
          ws.readyState === WebSocket.CLOSING)
      ) {
        connectWebSocket(code);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        handleResume();
      }
    };

    window.addEventListener("online", handleResume);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      unmountedRef.current = true;
      window.removeEventListener("online", handleResume);
      document.removeEventListener("visibilitychange", handleVisibility);
      clearSocketTimers();
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [clearSocketTimers, connectWebSocket]);

  const allQueueSongs = queue;
  const upcomingSongs = queue.filter((item) => item.status === "waiting");

  if (!room) {
    return (
      <div className="dark min-h-screen bg-black flex items-center justify-center">
        <Button
          variant="outline"
          size="sm"
          onClick={toggleLanguage}
          className="absolute top-4 right-4 font-bold"
          data-testid="button-language-toggle"
        >
          {language === 'vi' ? 'VI' : 'EN'}
        </Button>
        <Card className="p-8 max-w-md w-full mx-4 text-center">
          <Music className="w-16 h-16 mx-auto mb-6 text-primary" />
          <h1 className="text-3xl font-bold mb-4">{t.karaokeTV}</h1>
          <p className="text-muted-foreground mb-8 text-lg">
            {t.createRoomDescription}
          </p>
          <Button
            size="lg"
            onClick={createRoom}
            disabled={isCreatingRoom}
            data-testid="button-create-room"
            className="w-full text-lg py-6"
          >
            {isCreatingRoom ? t.creating : t.createRoom}
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="dark min-h-screen bg-black text-foreground flex flex-col">
      <audio
        ref={applauseRef}
        src="https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3"
        preload="auto"
      />
      
      {showScore && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
          data-testid="score-overlay"
        >
          <div className="text-center animate-in zoom-in-50 duration-500">
            <div className="flex justify-center gap-2 mb-4">
              {[...Array(5)].map((_, i) => (
                <Star 
                  key={i} 
                  className={`w-12 h-12 ${currentScore >= 60 + i * 10 ? 'text-yellow-400 fill-yellow-400' : 'text-muted-foreground'}`} 
                />
              ))}
            </div>
            <p className="text-8xl font-bold text-primary mb-4" data-testid="text-score">
              {currentScore}
            </p>
            <p className="text-3xl text-muted-foreground">{t.greatPerformance}</p>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between p-4 border-b border-border">
        <div className="flex items-center gap-4">
          <Music className="w-8 h-8 text-primary" />
          <h1 className="text-2xl font-bold">{t.karaoke}</h1>
          <div className="flex items-center gap-2 bg-card px-3 py-1.5 rounded-lg" data-testid="display-connected-devices">
            <Users className="w-5 h-5 text-muted-foreground" />
            <div className="flex items-center gap-1">
              {devices.length === 0 ? (
                <span className="text-sm text-muted-foreground">{t.noDevices}</span>
              ) : (
                devices.map((device) => (
                  <span
                    key={device.id}
                    className="flex items-center gap-1 bg-muted px-2 py-0.5 rounded text-sm"
                    data-testid={`device-${device.id}`}
                  >
                    {device.type === 'tv' ? (
                      <Monitor className="w-3 h-3" />
                    ) : (
                      <Smartphone className="w-3 h-3" />
                    )}
                    {device.name}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={toggleLanguage}
            className="font-bold"
            data-testid="button-language-toggle"
          >
            {language === 'vi' ? 'VI' : 'EN'}
          </Button>
          <div
            className="flex items-center gap-4 bg-card px-4 py-2 rounded-lg"
            data-testid="display-room-code"
          >
            <div
              className="qr-code-surface bg-white p-1 rounded-lg shrink-0"
              data-testid="qr-code-header"
            >
              <QRCodeCanvas
                value={`${window.location.origin}/mobile?room=${room.code}`}
                size={64}
                level="M"
                marginSize={2}
                bgColor="#FFFFFF"
                fgColor="#000000"
              />
            </div>
            <div className="flex flex-col">
              <span className="text-sm text-muted-foreground">{t.scanToJoin}</span>
              <span className="text-3xl font-bold tracking-wider text-primary">
                {room.code}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col">
        <div className={`w-full px-4 pt-4 ${!currentVideoId ? 'hidden' : ''}`}>
          <div
            ref={playerContainerRef}
            className="relative w-full"
            style={{ paddingBottom: "56.25%" }}
          >
            <div
              id="youtube-player"
              className="absolute inset-0 w-full h-full rounded-lg overflow-hidden bg-black"
              data-testid="video-player"
            />
          </div>
          
          <div
            className="flex items-center justify-between mt-4 bg-card rounded-lg p-4 gap-4"
            data-testid="playback-controls"
          >
            <div className="flex-1 min-w-0">
              <p
                className="text-lg font-medium truncate"
                data-testid="text-current-song"
              >
                {currentTitle || t.unknownSong}
              </p>
              <p className="text-sm text-muted-foreground">{t.nowPlaying}</p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                size="lg"
                variant="outline"
                onClick={handlePlayPause}
                data-testid="button-play-pause"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5" />
                ) : (
                  <Play className="w-5 h-5" />
                )}
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={handleSkip}
                data-testid="button-skip"
              >
                <SkipForward className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </div>
        
        <div
          className={`flex-1 flex items-center justify-center ${currentVideoId ? 'hidden' : ''}`}
          data-testid="display-empty-state"
        >
          <div className="text-center p-12">
            <div
              className="qr-code-surface bg-white p-4 rounded-2xl inline-block mb-6"
              data-testid="qr-code-container"
            >
              <QRCodeCanvas
                value={`${window.location.origin}/mobile?room=${room.code}`}
                size={200}
                level="H"
                marginSize={2}
                bgColor="#FFFFFF"
                fgColor="#000000"
              />
            </div>
            <h2 className="text-3xl font-bold mb-2">{t.scanToJoin}</h2>
            <p className="text-xl text-muted-foreground mb-4">
              {t.orEnterCode}
            </p>
            <div className="flex items-center justify-center gap-3">
              <span className="text-5xl font-bold tracking-wider text-primary">
                {room.code}
              </span>
            </div>
          </div>
        </div>

        <div className="border-t border-border bg-card mt-auto">
          <div className="flex items-center justify-between p-3 border-b border-border">
            <h2 className="text-lg font-bold">{t.upNext}</h2>
            <p className="text-sm text-muted-foreground">
              {allQueueSongs.length} {allQueueSongs.length !== 1 ? t.songs : t.song}
            </p>
          </div>
          <ScrollArea className="h-32">
            <div className="p-3 flex gap-3 overflow-x-auto">
              {allQueueSongs.length === 0 ? (
                <div className="flex items-center justify-center w-full py-4 text-muted-foreground">
                  <Music className="w-6 h-6 mr-2 opacity-50" />
                  <p>{t.queueEmpty}</p>
                </div>
              ) : (
                allQueueSongs.map((item, index) => (
                  <Card
                    key={item.id}
                    className={`p-2 flex gap-2 items-center shrink-0 w-72 hover-elevate transition-all ${item.status === 'playing' ? 'border-primary border-2' : ''}`}
                    data-testid={`card-queue-item-${item.id}`}
                  >
                    <div className={`w-6 h-6 rounded flex items-center justify-center text-xs font-bold shrink-0 ${item.status === 'playing' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                      {item.status === 'playing' ? (
                        <Music className="w-3 h-3" />
                      ) : (
                        index + 1
                      )}
                    </div>
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="w-12 h-9 object-cover rounded shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p
                        className="font-medium text-sm truncate"
                        data-testid={`text-queue-title-${item.id}`}
                      >
                        {item.title}
                      </p>
                      <div className="flex items-center gap-2">
                        {item.status === 'playing' && (
                          <span className="text-xs text-primary font-medium">{t.playing}</span>
                        )}
                        {item.duration && (
                          <p className="text-xs text-muted-foreground">
                            {item.duration}
                          </p>
                        )}
                      </div>
                    </div>
                  </Card>
                ))
              )}
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
