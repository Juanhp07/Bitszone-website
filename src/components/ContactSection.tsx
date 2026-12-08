import React, { useState, useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight, Headphones } from 'lucide-react';

export const ContactSection = () => {
  const [email, setEmail] = useState('');
  const containerRef = useRef<HTMLElement>(null);

  // Misma animación de aparición basada en scroll que las demás secciones
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start 95%', 'end 5%'],
  });
  const headerY = useTransform(scrollYProgress, [0, 0.3, 0.7, 1], [150, 0, 0, -350]);
  const headerOpacity = useTransform(scrollYProgress, [0, 0.2, 0.8, 1], [0, 1, 1, 0]);
  const headerScale = useTransform(scrollYProgress, [0, 0.3, 0.7, 1], [0.6, 1, 1, 0.85]);

  const cardY = useTransform(scrollYProgress, [0.1, 0.4, 0.6, 1], [250, 0, 0, -150]);
  const cardOpacity = useTransform(scrollYProgress, [0.1, 0.3, 0.7, 1], [0, 1, 1, 0]);
  const cardScale = useTransform(scrollYProgress, [0.1, 0.4, 0.6, 1], [0.5, 1, 1, 0.9]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    try {
      sessionStorage.setItem('bz_prefill_email', trimmed);
      localStorage.setItem('bz_prefill_email', trimmed);
    } catch {}
    window.location.href = '/login';
  };

  return (
    <section
      id="empezar"
      ref={containerRef}
      className="py-24 lg:py-32 px-6 w-full relative min-h-screen flex items-center justify-center z-10"
    >
      <style>{CSS}</style>

      <div className="w-full max-w-[920px] relative z-10">
        {/* Encabezado con animación de entrada igual a las demás secciones */}
        <motion.div
          style={{ y: headerY, opacity: headerOpacity, scale: headerScale }}
          className="text-center w-full mb-12 lg:mb-16 flex flex-col items-center"
        >
          <span className="font-jetbrains text-xs font-bold tracking-[0.22em] text-white/35 uppercase mb-4">
            Empieza ahora
          </span>
          <h2 className="text-4xl md:text-5xl lg:text-7xl font-sora font-extrabold tracking-tighter text-white leading-[1.05]">
            Tu música offline<br />
            <span className="contact-shimmer text-transparent bg-clip-text inline-block mt-2 pb-1">
              te espera.
            </span>
          </h2>
          <p className="mt-5 text-[15px] md:text-[18px] text-[#a1a1aa] font-inter max-w-[48ch]">
            Ingresa tu correo para entrar o crear tu cuenta en segundos, sin contraseñas.
          </p>
        </motion.div>

        {/* Tarjeta Liquid Glass de acceso rápido sin bordes blancos */}
        <motion.div
          style={{
            y: cardY,
            opacity: cardOpacity,
            scale: cardScale,
            background: 'rgba(12, 8, 20, 0.45)',
            backdropFilter: 'blur(48px)',
            WebkitBackdropFilter: 'blur(48px)',
            boxShadow:
              '0 30px 60px -15px rgba(0, 0, 0, 0.8), inset 0 1px 0px rgba(255, 255, 255, 0.05)',
          }}
          className="relative overflow-hidden rounded-[2rem] lg:rounded-[2.5rem] p-8 sm:p-10 lg:p-14"
        >
          {/* Línea especular superior sutil */}
          <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none" />

          {/* Brillo ambiental violeta */}
          <div
            className="absolute -bottom-32 -right-32 w-[480px] h-[480px] rounded-full mix-blend-screen pointer-events-none opacity-20"
            style={{
              background: 'radial-gradient(circle, #a855f7 0%, transparent 70%)',
              filter: 'blur(80px)',
            }}
          />

          <div className="relative z-10 flex flex-col items-center">
            <form
              onSubmit={handleSubmit}
              className="w-full flex flex-col sm:flex-row items-stretch sm:items-center gap-4"
            >
              <input
                id="quick-login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Ingresa tu correo electrónico"
                aria-label="Correo electrónico"
                className="contact-field flex-1 rounded-full px-6 py-4 text-base font-inter text-white placeholder:text-white/50 focus:placeholder:text-white/30"
              />
              <button
                type="submit"
                className="contact-submit-btn inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-full text-base font-inter font-medium text-white cursor-pointer flex-shrink-0"
              >
                <span>Entrar a Bitszone</span>
                <ArrowRight size={18} />
              </button>
            </form>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-between w-full gap-4 pt-6 border-t border-white/[0.06]">
              <span className="font-jetbrains text-[11px] tracking-[0.14em] uppercase text-white/35">
                Gratis • Sin contraseñas • Hasta 5 GB offline
              </span>

              <a
                href="/player"
                className="inline-flex items-center gap-2 text-sm font-inter font-medium text-white/70 hover:text-[#FF9FFC] no-underline transition-colors"
              >
                <Headphones size={16} />
                <span>Explorar el reproductor sin cuenta</span>
                <ArrowRight size={14} />
              </a>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

const CSS = `
.contact-shimmer {
  background-image: linear-gradient(100deg, #d8b4fe 0%, #a855f7 30%, #FF9FFC 50%, #a855f7 70%, #d8b4fe 100%);
  background-size: 220% 100%;
  animation: contact-shimmer 6s ease-in-out infinite;
  filter: drop-shadow(0 0 22px rgba(168, 85, 247, 0.3));
}
@keyframes contact-shimmer {
  0%, 100% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
}
.contact-field {
  border: none !important;
  outline: none !important;
  background: rgba(255, 255, 255, 0.05);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.06);
  transition: background-color 0.25s ease, box-shadow 0.25s ease;
}
.contact-field:focus {
  background: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 0 0 1px rgba(192, 132, 252, 0.45), 0 0 24px rgba(168, 85, 247, 0.16);
}
.contact-submit-btn {
  border: none !important;
  outline: none !important;
  background: linear-gradient(135deg, rgba(82, 39, 255, 0.88), rgba(168, 85, 247, 0.88));
  box-shadow: 0 10px 28px rgba(82, 39, 255, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.2);
  transition: transform 0.25s ease, box-shadow 0.25s ease, filter 0.25s ease;
}
.contact-submit-btn:hover {
  transform: translateY(-2px);
  filter: brightness(1.08);
  box-shadow: 0 14px 34px rgba(168, 85, 247, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.28);
}
@media (prefers-reduced-motion: reduce) {
  .contact-shimmer { animation: none; }
}
`;
