import React, { useEffect, useRef, useState } from 'react';
import type { AtmosphereState, WeatherCondition } from '../../types/index.ts';
import { soundEngine } from '../../utils/sound.ts';

interface AuroraBackdropProps {
  condition: WeatherCondition;
  atmosphere: AtmosphereState;
  auroraIntensity: number; // 0-100
  bgIntensity: number; // 0-100
  effectsEnabled: boolean;
  particleEffects?: boolean;
  animationIntensity?: number; // 0-100
  rainEffects?: boolean;
  thunderEffects?: boolean;
  lightningEffects?: boolean;
  ambienceEnabled?: boolean;
  ambientSound?: string;
  reducedMotion: boolean;
  lowPerfMode: boolean;
  accentColor?: string;
  theme?: string;
}

export const AuroraBackdrop: React.FC<AuroraBackdropProps> = ({
  condition,
  atmosphere,
  auroraIntensity,
  bgIntensity,
  effectsEnabled,
  particleEffects = true,
  animationIntensity = 80,
  rainEffects = true,
  thunderEffects = true,
  lightningEffects = true,
  ambienceEnabled = true,
  ambientSound = 'cosmic_rain',
  reducedMotion,
  lowPerfMode,
  accentColor = '#34d399',
  theme = 'deep_night',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [lightningFlash, setLightningFlash] = useState(0);

  const effectiveCondition: WeatherCondition = atmosphere.worldStormActive ? 'thunderstorm' : condition;
  const effectiveAurora = Math.min(100, Math.max(8, auroraIntensity * 0.65 + atmosphere.auroraActivity * 0.55 + (atmosphere.worldStormActive ? 25 : 0)));
  const isCloudy = effectiveCondition === 'cloudy' || effectiveCondition === 'rain' || effectiveCondition === 'heavy_rain' || effectiveCondition === 'thunderstorm';

  useEffect(() => {
    soundEngine.updateAmbientWeather(effectsEnabled && ambienceEnabled && !lowPerfMode, effectiveCondition, ambientSound);
    return () => {
      soundEngine.stopAmbient();
    };
  }, [effectsEnabled, ambienceEnabled, lowPerfMode, effectiveCondition, ambientSound]);

  // Occasional thunder & lightning during Thunderstorm or World Storm
  useEffect(() => {
    if (!effectsEnabled || reducedMotion || effectiveCondition !== 'thunderstorm' || (!thunderEffects && !lightningEffects)) {
      setLightningFlash(0);
      return;
    }

    let timeoutId: number;
    const scheduleFlash = () => {
      const delay = 7000 + Math.random() * 11000;
      timeoutId = window.setTimeout(() => {
        if (lightningEffects) {
          setLightningFlash(0.28);
          setTimeout(() => setLightningFlash(0.08), 110);
          setTimeout(() => setLightningFlash(0.22), 200);
          setTimeout(() => setLightningFlash(0), 420);
        }
        if (thunderEffects && ambienceEnabled) {
          soundEngine.playThunderRumble();
        }
        scheduleFlash();
      }, delay);
    };
    scheduleFlash();
    return () => clearTimeout(timeoutId);
  }, [effectsEnabled, reducedMotion, effectiveCondition, thunderEffects, lightningEffects, ambienceEnabled]);

  // Canvas particle layer: stars, rain, heavy rain, or snow
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const starCount = !particleEffects ? 0 : lowPerfMode ? 30 : 95;
    const stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight * 0.72,
      r: Math.random() * 1.4 + 0.4,
      phase: Math.random() * Math.PI * 2,
    }));

    const isRaining = rainEffects && (effectiveCondition === 'rain' || effectiveCondition === 'heavy_rain' || effectiveCondition === 'thunderstorm');
    const isSnowing = effectiveCondition === 'snow';
    const particleCount = !effectsEnabled || !particleEffects || lowPerfMode
      ? 0
      : isRaining
      ? effectiveCondition === 'heavy_rain' || effectiveCondition === 'thunderstorm'
        ? 150
        : 75
      : isSnowing
      ? 70
      : 0;

    const speedFactor = Math.max(0.2, animationIntensity / 100);
    const drops = Array.from({ length: particleCount }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      len: isRaining ? 12 + Math.random() * 14 : 2 + Math.random() * 2.5,
      vy: (isRaining ? (effectiveCondition === 'heavy_rain' ? 13 : 9) + Math.random() * 4 : 0.9 + Math.random() * 1.1) * speedFactor,
      vx: (isRaining ? -1.4 : (Math.random() - 0.5) * 0.7) * speedFactor,
      alpha: 0.15 + Math.random() * 0.3,
    }));

    let tick = 0;
    const render = () => {
      tick += 0.015 * speedFactor;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Stars
      const starOpacity = isCloudy ? 0.25 : 0.75;
      for (const s of stars) {
        const twinkle = reducedMotion ? 0.7 : 0.45 + 0.55 * Math.sin(tick + s.phase);
        ctx.fillStyle = `rgba(226, 232, 240, ${starOpacity * twinkle})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Weather particles
      if (effectsEnabled && !reducedMotion && drops.length > 0) {
        for (const d of drops) {
          if (isRaining) {
            ctx.strokeStyle = `rgba(148, 197, 255, ${d.alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x + d.vx * 1.5, d.y + d.len);
            ctx.stroke();
          } else if (isSnowing) {
            ctx.fillStyle = `rgba(226, 238, 255, ${d.alpha + 0.15})`;
            ctx.beginPath();
            ctx.arc(d.x, d.y, d.len, 0, Math.PI * 2);
            ctx.fill();
          }

          d.x += d.vx;
          d.y += d.vy;
          if (d.y > canvas.height) {
            d.y = -20;
            d.x = Math.random() * canvas.width;
          }
          if (d.x < 0) d.x = canvas.width;
          if (d.x > canvas.width) d.x = 0;
        }
      }

      if (!reducedMotion && !lowPerfMode) {
        animId = requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [effectsEnabled, particleEffects, animationIntensity, rainEffects, reducedMotion, lowPerfMode, effectiveCondition, isCloudy]);

  const auroraOpacity = effectsEnabled ? (effectiveAurora / 100) * (isCloudy ? 0.28 : 0.55) * (bgIntensity / 100) : 0.14;
  const staticMotion = reducedMotion || lowPerfMode || animationIntensity < 10;

  const baseGradient =
    theme === 'obsidian_eclipse'
      ? 'radial-gradient(circle at 50% 0%, #11131d 0%, #05060b 65%, #020306 100%)'
      : theme === 'crimson_nebula'
      ? 'radial-gradient(circle at 50% 0%, #241022 0%, #090612 65%, #040308 100%)'
      : theme === 'violet_pulse'
      ? 'radial-gradient(circle at 50% 0%, #1c1238 0%, #070815 62%, #03040b 100%)'
      : effectiveCondition === 'heavy_rain' || effectiveCondition === 'thunderstorm'
      ? 'radial-gradient(circle at 50% 0%, #0d1629 0%, #050811 65%, #03050b 100%)'
      : 'radial-gradient(circle at 50% 0%, #0f1b33 0%, #060a16 58%, #04060d 100%)';

  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10 bg-[#050811]" aria-hidden="true">
      {/* Deep Futuristic Night Sky Base */}
      <div className="absolute inset-0 transition-opacity duration-1000" style={{ background: baseGradient }} />

      {/* Slowly moving Atmospheric Ribbons */}
      <div
        className={`absolute -top-1/3 -left-1/4 w-[150%] h-[85%] blur-3xl transition-opacity duration-1000 ${
          staticMotion ? '' : 'aurora-layer-1'
        }`}
        style={{
          opacity: auroraOpacity,
          background: `radial-gradient(ellipse 55% 40% at 35% 45%, ${accentColor}55, transparent 70%), radial-gradient(ellipse 45% 35% at 70% 35%, rgba(99, 102, 241, 0.35), transparent 72%)`,
        }}
      />
      <div
        className={`absolute -top-1/4 -right-1/4 w-[130%] h-[75%] blur-3xl transition-opacity duration-1000 ${
          staticMotion ? '' : 'aurora-layer-2'
        }`}
        style={{
          opacity: auroraOpacity * 0.75,
          background: `radial-gradient(ellipse 50% 35% at 62% 40%, rgba(16, 185, 129, 0.36), transparent 68%), radial-gradient(ellipse 40% 30% at 28% 55%, rgba(139, 92, 246, 0.28), transparent 70%)`,
        }}
      />

      {/* Cloud Veil during Cloudy/Rain/Storm */}
      {effectsEnabled && isCloudy && (
        <div
          className={`absolute inset-x-0 top-0 h-2/3 opacity-45 blur-2xl ${staticMotion ? '' : 'cloud-drift'}`}
          style={{
            background:
              'radial-gradient(ellipse 60% 35% at 25% 20%, rgba(30, 41, 59, 0.65), transparent 70%), radial-gradient(ellipse 55% 40% at 75% 15%, rgba(15, 23, 42, 0.7), transparent 70%)',
          }}
        />
      )}

      {/* Canvas Particles (Stars, Rain, Snow) */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Subtle Lightning Flash */}
      {lightningFlash > 0 && (
        <div
          className="absolute inset-0 bg-indigo-100 transition-opacity duration-150"
          style={{ opacity: lightningFlash }}
        />
      )}

      {/* Readability Scrim */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#050811]/25 to-[#050811]/65" />
    </div>
  );
};
