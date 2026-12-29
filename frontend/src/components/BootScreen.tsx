import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { sound } from "../audio/soundEngine";

interface BootScreenProps {
  onFinish: () => void;
}

export function BootScreen({ onFinish }: BootScreenProps) {
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    return sound.boot(() => {
      onFinishRef.current();
    });
  }, []);

  return (
    <motion.div
      key="boot-screen"
      initial={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 0.98, filter: "blur(8px)" }}
      transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
      onClick={onFinish}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        background: "#000000",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        willChange: "transform, opacity, filter",
      }}
    >
      <motion.div
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        style={{ display: "flex", flexDirection: "column", alignItems: "center" }}
      >
        <svg width="64" height="64" viewBox="0 0 80 80" fill="none">
          <motion.path
            d="M40 10L68 62H51L40 41L29 62H12L40 10Z"
            stroke="#ffffff"
            strokeWidth="3"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.85, ease: "easeOut" }}
          />
          <motion.path
            d="M40 30L50 50H30L40 30Z"
            fill="#ffffff"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.9 }}
            transition={{ delay: 0.4, duration: 0.4 }}
          />
        </svg>

        <motion.h1
          className="font-display"
          initial={{ opacity: 0, letterSpacing: "0.4em" }}
          animate={{ opacity: 1, letterSpacing: "0.26em" }}
          transition={{ delay: 0.25, duration: 0.7 }}
          style={{
            margin: "20px 0 0",
            fontSize: 26,
            fontWeight: 600,
            textTransform: "uppercase",
            paddingLeft: "0.26em",
            color: "#ffffff",
          }}
        >
          ASCEND
        </motion.h1>
      </motion.div>
    </motion.div>
  );
}
