import React, { useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";

export const TypingAnimation = ({
  text = "",
  speed = 200, // ms per word
  isLatest = false,
  markdownComponents = {},
  onComplete,
}) => {
  const [displayedText, setDisplayedText] = useState("");

  useEffect(() => {
    if (!isLatest || !text) {
      setDisplayedText(text);
      onComplete?.();
      return;
    }

    const words = text.split(" ");
    let index = 0;

    function typeNextWord() {
      if (index < words.length) {
        setDisplayedText((prev) => prev + (index > 0 ? " " : "") + words[index]);
        index++;

        setTimeout(typeNextWord, speed);
      } else {
        onComplete?.();
      }
    }

    // reset first
    setDisplayedText("");
    typeNextWord();

    return () => {
      index = words.length; // stop animation if component unmounts
    };
  }, [text, isLatest]);

  return (
    <ReactMarkdown components={markdownComponents}>
      {displayedText}
    </ReactMarkdown>
  );
};
