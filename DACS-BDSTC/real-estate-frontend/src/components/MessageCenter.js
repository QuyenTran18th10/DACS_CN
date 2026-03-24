"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate, useLocation, useParams } from "react-router-dom";
import axios from "axios";
import {
  FaSearch,
  FaEllipsisV,
  FaTrash,
  FaEnvelope,
  FaEnvelopeOpen,
  FaHome,
  FaPaperPlane,
  FaImage,
  FaVideo,
  FaTimes,
  FaReply,
  FaCopy,
  FaShare,
  FaCheckCircle,
} from "react-icons/fa";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";

// ✅ DEBOUNCE FUNCTION
const debounce = (func, delay) => {
  let timeoutId;
  return (...args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func(...args), delay);
  };
};

const API_URL = "http://localhost:5000/api";
const SERVER_URL = "http://localhost:5000";

// ✅ SAFE IMAGE COMPONENT
const SafeImage = ({ src, alt = "Hình ảnh", onClick, className = "" }) => {
  const [error, setError] = useState(false);

  if (error) {
    return (
      <div className="flex items-center justify-center px-3 py-2 text-xs italic text-gray-500 bg-gray-100 rounded-lg">
        ⚠️ Hình ảnh không còn tồn tại
      </div>
    );
  }

  return (
    <img
      src={src.startsWith("http") ? src : `${SERVER_URL}${src}`}
      alt={alt}
      className={`max-w-xs rounded-xl cursor-pointer transition-all duration-300 hover:opacity-90 hover:scale-105 shadow-md ${className}`}
      onClick={onClick}
      onError={() => setError(true)}
    />
  );
};

// ✅ SAFE VIDEO COMPONENT
const SafeVideo = ({ src }) => {
  const [error, setError] = useState(false);

  if (error) {
    return (
      <div className="px-3 py-2 text-xs italic text-gray-500 bg-gray-100 rounded-lg">
        ⚠️ Video không còn tồn tại
      </div>
    );
  }

  return (
    <video
      controls
      className="max-w-xs transition-all duration-300 shadow-md rounded-xl hover:shadow-lg"
      onError={() => setError(true)}
    >
      <source
        src={src.startsWith("http") ? src : `${SERVER_URL}${src}`}
        type="video/mp4"
      />
      Trình duyệt không hỗ trợ video
    </video>
  );
};

// ✅ MESSAGE STATUS COMPONENT
const MessageStatus = ({ status, isMe }) => {
  if (!isMe) return null;

  switch (status) {
    case "pending":
      return (
        <span className="ml-1 text-xs text-gray-400 animate-pulse">⏳</span>
      );
    case "sent":
      return <span className="ml-1 text-xs text-blue-300">✓</span>;
    case "delivered":
      return <span className="ml-1 text-xs text-blue-300">✓✓</span>;
    case "seen":
      return <span className="ml-1 text-xs text-green-400">✓✓</span>;
    default:
      return null;
  }
};

// ✅ TYPING INDICATOR COMPONENT
const TypingIndicator = () => {
  return (
    <div className="flex items-start gap-2 mb-3 animate-fadeIn">
      <div className="flex items-center gap-1 px-4 py-3 shadow-sm bg-gradient-to-r from-gray-200 to-gray-100 rounded-2xl">
        <div className="flex gap-1">
          <span
            className="w-2 h-2 bg-gray-600 rounded-full animate-bounce"
            style={{ animationDelay: "0ms" }}
          ></span>
          <span
            className="w-2 h-2 bg-gray-600 rounded-full animate-bounce"
            style={{ animationDelay: "150ms" }}
          ></span>
          <span
            className="w-2 h-2 bg-gray-600 rounded-full animate-bounce"
            style={{ animationDelay: "300ms" }}
          ></span>
        </div>
      </div>
    </div>
  );
};

const MessageCenter = () => {
  const { currentUser } = useAuth();
  const { socket, onlineUsers, isConnected } = useSocket();
  const navigate = useNavigate();
  const location = useLocation();
  const { conversationId } = useParams();

  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [menuOpen, setMenuOpen] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedVideo, setSelectedVideo] = useState(null);
  const messagesEndRef = useRef(null);

  const [messageMenuOpen, setMessageMenuOpen] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [forwardingMessage, setForwardingMessage] = useState(null);
  const [showForwardModal, setShowForwardModal] = useState(false);

  const [typingUsers, setTypingUsers] = useState({});
  const [currentTime, setCurrentTime] = useState(Date.now());

  const socketRef = useRef(socket);
  const activeConversationRef = useRef(activeConversation);

  const [showMobileChat, setShowMobileChat] = useState(false);

  // ✅ UPDATE REF
  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  useEffect(() => {
    activeConversationRef.current = activeConversation;
  }, [activeConversation]);

  // ✅ AUTO-REFRESH TIME
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  // ✅ DEBOUNCED TYPING
  const emitTyping = useCallback(
    debounce((receiverId, propertyId) => {
      if (socketRef.current) {
        socketRef.current.emit("typing", {
          senderId: currentUser.MaNgDung,
          receiverId,
          propertyId,
          isTyping: true,
        });
      }
    }, 300),
    [currentUser]
  );

  const emitStopTyping = useCallback(
    debounce((receiverId, propertyId) => {
      if (socketRef.current) {
        socketRef.current.emit("typing", {
          senderId: currentUser.MaNgDung,
          receiverId,
          propertyId,
          isTyping: false,
        });
      }
    }, 1000),
    [currentUser]
  );

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // ✅ SOCKET LISTENERS
  useEffect(() => {
    if (!socket) return;

    socket.on("message_delivered", (data) => {
      if (!data || !data.messageId) return;
      setMessages((prev) =>
        prev.map((msg) =>
          msg.MaTN === data.messageId
            ? { ...msg, TrangThaiGui: "delivered" }
            : msg
        )
      );
    });

    socket.on("messages_seen", (data) => {
      if (!data || !data.messageIds) return;
      setMessages((prev) =>
        prev.map((msg) =>
          data.messageIds.includes(msg.MaTN)
            ? { ...msg, TrangThaiGui: "seen" }
            : msg
        )
      );
    });

    socket.on("new_message", (message) => {
      if (!message || !message.MaTN) return;

      const currentUserId = currentUser.MaNgDung;
      const isFromOther = message.MaNgMua !== currentUserId;

      if (isFromOther) {
        setMessages((prev) => {
          const exists = prev.some((msg) => msg.MaTN === message.MaTN);
          if (exists) return prev;
          return [...prev, message];
        });

        const isActive =
          activeConversationRef.current &&
          activeConversationRef.current.user.MaNgDung === message.MaNgMua &&
          (activeConversationRef.current.property?.MaTTND || null) ===
            (message.MaTTND || null);

        if (isActive) {
          socket.emit("messages_seen", {
            receiverId: currentUserId,
            senderId: message.MaNgMua,
            messageIds: [message.MaTN],
          });

          setConversations((prev) =>
            prev.map((conv) =>
              conv.user.MaNgDung === message.MaNgMua &&
              (conv.property?.MaTTND || null) === (message.MaTTND || null)
                ? { ...conv, lastMessage: message, unreadCount: 0 }
                : conv
            )
          );
        } else {
          setConversations((prev) =>
            prev.map((conv) =>
              conv.user.MaNgDung === message.MaNgMua &&
              (conv.property?.MaTTND || null) === (message.MaTTND || null)
                ? {
                    ...conv,
                    lastMessage: message,
                    unreadCount: (conv.unreadCount || 0) + 1,
                  }
                : conv
            )
          );
        }
      } else {
        setConversations((prev) =>
          prev.map((conv) =>
            conv.user.MaNgDung === message.MaNgBan &&
            (conv.property?.MaTTND || null) === (message.MaTTND || null)
              ? { ...conv, lastMessage: message }
              : conv
          )
        );
      }
    });

    socket.on("typing", (data) => {
      if (!data || !data.senderId) return;

      if (
        data.receiverId === currentUser.MaNgDung &&
        activeConversationRef.current &&
        activeConversationRef.current.user.MaNgDung === data.senderId
      ) {
        setTypingUsers((prev) => ({
          ...prev,
          [data.senderId]: data.isTyping,
        }));

        if (data.isTyping) {
          setTimeout(() => {
            setTypingUsers((prev) => ({ ...prev, [data.senderId]: false }));
          }, 3000);
        }
      }
    });

    return () => {
      socket.off("message_delivered");
      socket.off("messages_seen");
      socket.off("new_message");
      socket.off("typing");
    };
  }, [socket, currentUser]);

  useEffect(() => {
    if (!currentUser) navigate("/auth");
  }, [currentUser, navigate]);

  // ✅ FETCH CONVERSATIONS
  const fetchConversations = useCallback(async () => {
    if (!currentUser) return;
    try {
      setLoading(true);
      const token = localStorage.getItem("token");
      const response = await axios.get(`${API_URL}/messages/conversations`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.data || !Array.isArray(response.data)) {
        setError("Định dạng phản hồi không hợp lệ");
        setLoading(false);
        return;
      }

      if (response.data.length > 0 && !response.data[0].user) {
        const conversationsWithDetails = [];
        const currentActive = activeConversationRef.current;

        for (const conv of response.data) {
          try {
            const userResponse = await axios.get(
              `${API_URL}/users/${conv.OtherUserId}`,
              { headers: { Authorization: `Bearer ${token}` } }
            );

            const user = userResponse.data;
            if (user.AnhDaiDien) {
              user.AnhDaiDien = `${SERVER_URL}${user.AnhDaiDien}`;
            }

            let propertyDetails = null;
            if (conv.MaTTND) {
              const propertyResponse = await axios.get(
                `${API_URL}/properties/${conv.MaTTND}`,
                { headers: { Authorization: `Bearer ${token}` } }
              );
              propertyDetails = propertyResponse.data;

              if (propertyDetails && propertyDetails.HinhAnh) {
                if (
                  Array.isArray(propertyDetails.HinhAnh) &&
                  propertyDetails.HinhAnh.length > 0
                ) {
                  // Keep array
                } else if (
                  typeof propertyDetails.HinhAnh === "string" &&
                  propertyDetails.HinhAnh.startsWith("http")
                ) {
                  // Keep as is
                } else if (typeof propertyDetails.HinhAnh === "string") {
                  propertyDetails.HinhAnh = `${SERVER_URL}${propertyDetails.HinhAnh}`;
                }
              }
            }

            const messagesResponse = await axios.get(
              `${API_URL}/messages/${conv.OtherUserId}${
                conv.MaTTND ? `?propertyId=${conv.MaTTND}` : ""
              }`,
              { headers: { Authorization: `Bearer ${token}` } }
            );

            const lastMessage =
              messagesResponse.data.length > 0
                ? messagesResponse.data[messagesResponse.data.length - 1]
                : null;

            const isActiveConversation =
              currentActive &&
              currentActive.user.MaNgDung === conv.OtherUserId &&
              ((!currentActive.property && !conv.MaTTND) ||
                currentActive.property?.MaTTND === conv.MaTTND);

            let unreadCount = 0;

            if (isActiveConversation) {
              unreadCount = 0;
            } else {
              unreadCount = messagesResponse.data.filter(
                (msg) =>
                  msg.MaNgBan === currentUser.MaNgDung &&
                  msg.MaNgMua === conv.OtherUserId &&
                  !msg.TrangThaiDoc
              ).length;
            }

            conversationsWithDetails.push({
              user: user,
              property: propertyDetails,
              lastMessage: lastMessage,
              unreadCount: unreadCount,
            });
          } catch (error) {
            console.error(`Error fetching details:`, error);
          }
        }
        setConversations(conversationsWithDetails);
      } else {
        setConversations(response.data);
      }
      setLoading(false);
    } catch (error) {
      console.error("Lỗi:", error);
      setError("Không thể tải danh sách");
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    fetchConversations();
  }, [currentUser]);

  // ✅ FILTER DISPLAYED MESSAGES
  const displayedMessages = useMemo(() => {
    if (!activeConversation) return [];

    const otherUserId = activeConversation.user.MaNgDung;
    const propertyId = activeConversation.property?.MaTTND || null;

    return messages.filter((msg) => {
      const isRelevantUser =
        (msg.MaNgMua === currentUser.MaNgDung && msg.MaNgBan === otherUserId) ||
        (msg.MaNgMua === otherUserId && msg.MaNgBan === currentUser.MaNgDung);

      const isRelevantProperty = (msg.MaTTND || null) === propertyId;

      return isRelevantUser && isRelevantProperty;
    });
  }, [messages, activeConversation, currentUser]);

  // ✅ PARSE CONVERSATION ID FROM URL
  useEffect(() => {
    if (!conversationId || conversations.length === 0) return;

    const match = conversationId.match(/^u(\d+)(?:-p(\d+))?$/);

    if (!match) {
      console.error("❌ Invalid conversationId format:", conversationId);
      return;
    }

    const userId = parseInt(match[1]);
    const propertyId = match[2] ? parseInt(match[2]) : null;

    const isSameConversation =
      activeConversation &&
      activeConversation.user.MaNgDung === userId &&
      (activeConversation.property?.MaTTND || null) === propertyId;

    if (isSameConversation) {
      return;
    }

    const conv = conversations.find(
      (c) =>
        c.user.MaNgDung === userId &&
        (c.property?.MaTTND || null) === propertyId
    );

    if (conv) {
      setActiveConversation(conv);
      fetchMessages(conv.user.MaNgDung, conv.property?.MaTTND);
    } else {
      navigate("/tin-nhan", { replace: true });
    }
  }, [conversationId, conversations]);

  // ✅ HANDLE LOCATION STATE
  useEffect(() => {
    if (location.state?.conversation) {
      const conversationData = location.state.conversation;

      const conversation = {
        user: conversationData.user,
        property: conversationData.property,
        lastMessage: conversationData.lastMessage || null,
        unreadCount: conversationData.unreadCount || 0,
      };

      setActiveConversation(conversation);
      setMessages([]);

      if (conversationData.hasMessages) {
        fetchMessages(
          conversationData.user.MaNgDung,
          conversationData.property?.MaTTND
        );
      }

      const messageIds = messages
        .filter((m) => m.MaNgMua !== currentUser.MaNgDung)
        .map((m) => m.MaTN);
      if (messageIds.length > 0 && socket) {
        socket.emit("messages_seen", {
          receiverId: currentUser.MaNgDung,
          senderId: activeConversation.user.MaNgDung,
          messageIds: messageIds,
        });
      }

      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  // ✅ FETCH MESSAGES
  const fetchMessages = async (userId, propertyId = null) => {
    try {
      const token = localStorage.getItem("token");
      const url = propertyId
        ? `${API_URL}/messages/${userId}?propertyId=${propertyId}`
        : `${API_URL}/messages/${userId}`;

      const response = await axios.get(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      setMessages(response.data);

      const unseenMessageIds = response.data
        .filter(
          (m) =>
            m.MaNgMua !== currentUser.MaNgDung &&
            m.MaNgMua === userId &&
            m.TrangThaiGui !== "seen"
        )
        .map((m) => m.MaTN);

      if (unseenMessageIds.length > 0 && socket && socket.connected) {
        socket.emit("messages_seen", {
          receiverId: currentUser.MaNgDung,
          senderId: userId,
          messageIds: unseenMessageIds,
        });
      }
    } catch (error) {
      console.error("Lỗi khi tải tin nhắn:", error);
    }
  };

  // ✅ SELECT CONVERSATION
  const handleSelectConversation = (conversation) => {
    const convId = conversation.property
      ? `u${conversation.user.MaNgDung}-p${conversation.property.MaTTND}`
      : `u${conversation.user.MaNgDung}`;

    if (conversationId === convId) {
      if (
        !activeConversation ||
        activeConversation.user.MaNgDung !== conversation.user.MaNgDung ||
        (activeConversation.property?.MaTTND || null) !==
          (conversation.property?.MaTTND || null)
      ) {
        setActiveConversation(conversation);
        fetchMessages(
          conversation.user.MaNgDung,
          conversation.property?.MaTTND
        );
        markAsRead(conversation.user.MaNgDung, conversation.property?.MaTTND);
      }
    } else {
      setActiveConversation(conversation);
      navigate(`/tin-nhan/${convId}`, { replace: true });
      fetchMessages(conversation.user.MaNgDung, conversation.property?.MaTTND);
      markAsRead(conversation.user.MaNgDung, conversation.property?.MaTTND);
    }

    setMenuOpen(null);
  };

  // ✅ MARK AS READ
  const markAsRead = async (userId, propertyId = null) => {
    try {
      const token = localStorage.getItem("token");
      const url = propertyId
        ? `${API_URL}/messages/read/${userId}?propertyId=${propertyId}`
        : `${API_URL}/messages/read/${userId}`;
      await axios.put(
        url,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setConversations((prev) =>
        prev.map((conv) => {
          if (
            conv.user.MaNgDung === userId &&
            ((!propertyId && !conv.property) ||
              (conv.property && conv.property.MaTTND === propertyId))
          ) {
            return { ...conv, unreadCount: 0 };
          }
          return conv;
        })
      );
    } catch (error) {
      console.error("Lỗi:", error);
    }
  };

  // ✅ DELETE CONVERSATION
  const handleDeleteConversation = async (userId, propertyId = null) => {
    try {
      const token = localStorage.getItem("token");
      const url = propertyId
        ? `${API_URL}/messages/conversation/${userId}?propertyId=${propertyId}`
        : `${API_URL}/messages/conversation/${userId}`;
      await axios.delete(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setConversations((prev) =>
        prev.filter(
          (conv) =>
            !(
              conv.user.MaNgDung === userId &&
              ((!propertyId && !conv.property) ||
                (conv.property && conv.property.MaTTND === propertyId))
            )
        )
      );
      if (activeConversation?.user.MaNgDung === userId) {
        setActiveConversation(null);
        setMessages([]);
      }
      setMenuOpen(null);
    } catch (error) {
      console.error("Lỗi:", error);
      alert("Không thể xóa");
    }
  };

  // ✅ SEND MESSAGE
  const handleSendMessage = async (e) => {
    e.preventDefault();

    if (!newMessage.trim() && !selectedImage && !selectedVideo) return;

    const tempMessage = {
      MaTN: `temp-${Date.now()}`,
      MaNgMua: currentUser.MaNgDung,
      MaNgBan: activeConversation.user.MaNgDung,
      MaTTND: activeConversation.property?.MaTTND || null,
      NoiDung: newMessage,
      ReplyTo: replyingTo ? replyingTo.NoiDung : null,
      NgayGui: new Date().toISOString(),
      TrangThaiGui: "pending",
      TrangThaiDoc: false,
      HinhAnh: selectedImage ? URL.createObjectURL(selectedImage) : null,
      Video: selectedVideo ? URL.createObjectURL(selectedVideo) : null,
    };

    setMessages((prev) => [...prev, tempMessage]);

    const messageContent = newMessage;
    const imageFile = selectedImage;
    const videoFile = selectedVideo;
    const replyContent = replyingTo;

    setNewMessage("");
    setSelectedImage(null);
    setSelectedVideo(null);
    setReplyingTo(null);

    try {
      const token = localStorage.getItem("token");
      const receiverId = activeConversation.user.MaNgDung;

      let response;

      if (!imageFile && !videoFile) {
        response = await axios.post(
          `${API_URL}/messages`,
          {
            MaNgBan: receiverId,
            MaTTND: activeConversation.property?.MaTTND || null,
            NoiDung: messageContent,
            ReplyTo: replyContent ? replyContent.NoiDung : null,
          },
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );
      } else {
        const formData = new FormData();
        formData.append("MaNgBan", receiverId);
        if (activeConversation.property) {
          formData.append("MaTTND", activeConversation.property.MaTTND);
        }
        formData.append("NoiDung", messageContent);
        if (replyContent) {
          formData.append("ReplyTo", replyContent.NoiDung);
        }
        if (imageFile) {
          formData.append("image", imageFile);
        }
        if (videoFile) {
          formData.append("video", videoFile);
        }

        response = await axios.post(`${API_URL}/messages`, formData, {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "multipart/form-data",
          },
        });
      }

      if (!response || !response.data) {
        throw new Error("Response hoặc response.data không hợp lệ");
      }

      setMessages((prev) =>
        prev.map((msg) => (msg.MaTN === tempMessage.MaTN ? response.data : msg))
      );

      if (socket) {
        socket.emit("send_message", response.data);
      }
    } catch (error) {
      console.error("LỖI TRONG handleSendMessage:", error);

      setMessages((prev) =>
        prev.filter((msg) => msg.MaTN !== tempMessage.MaTN)
      );

      setNewMessage(messageContent);
      setSelectedImage(imageFile);
      setSelectedVideo(videoFile);
      setReplyingTo(replyContent);

      alert(
        `Lỗi gửi tin nhắn: ${error.response?.data?.message || error.message}`
      );
    }
  };

  // ✅ MESSAGE CHANGE HANDLER
  const handleMessageChange = (e) => {
    const value = e.target.value;
    setNewMessage(value);

    if (activeConversation) {
      emitTyping(
        activeConversation.user.MaNgDung,
        activeConversation.property?.MaTTND
      );

      if (!value) {
        emitStopTyping(
          activeConversation.user.MaNgDung,
          activeConversation.property?.MaTTND
        );
      }
    }
  };

  // ✅ COPY MESSAGE
  const handleCopyMessage = (message) => {
    navigator.clipboard.writeText(message.NoiDung);
    alert("Đã sao chép tin nhắn");
    setMessageMenuOpen(null);
  };

  // ✅ REPLY MESSAGE
  const handleReplyMessage = (message) => {
    setReplyingTo(message);
    setMessageMenuOpen(null);
  };

  // ✅ FORWARD MESSAGE
  const handleForwardMessage = (message) => {
    setForwardingMessage(message);
    setShowForwardModal(true);
    setMessageMenuOpen(null);
  };

  // ✅ SEND FORWARD
  const handleSendForward = async (conversationToForward) => {
    try {
      const token = localStorage.getItem("token");
      await axios.post(
        `${API_URL}/messages`,
        {
          MaNgBan: conversationToForward.user.MaNgDung,
          MaTTND: conversationToForward.property?.MaTTND || null,
          NoiDung: `[Forwarded] ${forwardingMessage.NoiDung}`,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );
      alert("Đã chuyển tiếp tin nhắn");
      setShowForwardModal(false);
      setForwardingMessage(null);
    } catch (error) {
      console.error("Lỗi chuyển tiếp:", error);
      alert("Không thể chuyển tiếp tin nhắn");
    }
  };

  // ✅ FORMAT TIME
  const formatTime = (dateString) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now - date;

    if (diff < 24 * 60 * 60 * 1000 && date.getDate() === now.getDate()) {
      return date.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      });
    }

    if (diff < 7 * 24 * 60 * 60 * 1000) {
      const days = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
      return days[date.getDay()];
    }

    return date.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
    });
  };

  // ✅ FORMAT LAST SEEN
  const formatLastSeen = (lastSeenTime) => {
    if (!lastSeenTime) return "Không rõ";

    try {
      const now = new Date();
      const lastSeen = new Date(lastSeenTime);

      if (isNaN(lastSeen.getTime())) return "Không rõ";

      const diffMs = now - lastSeen;
      const diffSeconds = Math.floor(diffMs / 1000);
      const diffMinutes = Math.floor(diffSeconds / 60);
      const diffHours = Math.floor(diffMinutes / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffSeconds < 0) {
        return "Vừa xong";
      } else if (diffSeconds < 60) {
        return "Vừa xong";
      } else if (diffMinutes < 60) {
        return `${diffMinutes} phút trước`;
      } else if (diffHours < 24) {
        return `${diffHours} giờ trước`;
      } else if (diffDays < 7) {
        return `${diffDays} ngày trước`;
      } else if (diffDays < 30) {
        const weeks = Math.floor(diffDays / 7);
        return `${weeks} tuần trước`;
      } else {
        return lastSeen.toLocaleDateString("vi-VN", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        });
      }
    } catch (error) {
      return "Không rõ";
    }
  };

  // ✅ USER STATUS TEXT
  const userStatusText = useMemo(() => {
    if (!activeConversation) return "";

    const userStatus = onlineUsers[activeConversation.user.MaNgDung];

    if (!userStatus) {
      if (!isConnected) {
        return "Đang kết nối...";
      }
      return "Không hoạt động";
    }

    if (userStatus.isOnline && isConnected) {
      return "Đang hoạt động";
    }

    return `Hoạt động ${formatLastSeen(userStatus.lastSeen)}`;
  }, [activeConversation, onlineUsers, isConnected, currentTime]);

  // ✅ TRUNCATE MESSAGE
  const truncateMessage = (message, maxLength = 30) => {
    if (!message) return "";
    return message.length > maxLength
      ? message.substring(0, maxLength) + "..."
      : message;
  };

  // ✅ GET CONVERSATION KEY
  const getConversationKey = (conversation) => {
    return `${conversation.user.MaNgDung}-${
      conversation.property?.MaTTND || "general"
    }`;
  };

  // ✅ FILTERED CONVERSATIONS
  const filteredConversations = conversations.filter((conv) => {
    const userName = conv.user.HoTen || conv.user.Email;
    const propertyTitle = conv.property?.TieuDe;
    return (
      userName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (propertyTitle &&
        propertyTitle.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  });

  // ✅ LOADING STATE
  if (loading && conversations.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50">
        <div className="text-center animate-fadeIn">
          <div className="w-16 h-16 mx-auto mb-4 border-4 border-blue-600 rounded-full border-t-transparent animate-spin"></div>
          <p className="text-lg font-semibold text-gray-700">Đang tải...</p>
        </div>
      </div>
    );
  }

  // ✅ ERROR STATE
  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-red-50 via-white to-pink-50">
        <div className="text-center animate-fadeIn">
          <p className="mb-4 text-lg font-semibold text-red-600">{error}</p>
          <button
            onClick={fetchConversations}
            className="px-6 py-3 text-sm font-bold text-white transition-all duration-300 rounded-lg shadow-md bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 hover:shadow-lg hover:scale-105"
          >
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen pt-20 overflow-hidden bg-gradient-to-br from-gray-50 via-white to-blue-50">
      {/* ===== LEFT SIDEBAR ===== */}
      <div
        className={`
          flex flex-col border-r border-gray-200 bg-white shadow-lg flex-shrink-0
          w-full md:w-[380px]
          ${showMobileChat ? "hidden md:flex" : "flex"}
        `}
      >
        {/* Header */}
        <div className="flex-shrink-0 px-5 py-5 border-b border-gray-200 bg-gradient-to-r from-blue-600 to-indigo-600">
          <h1 className="text-xl font-bold text-white">💬 Trò chuyện</h1>
        </div>

        {/* Search */}
        <div className="flex-shrink-0 p-4 bg-gray-50">
          <div className="relative">
            <input
              type="text"
              placeholder="Tìm kiếm cuộc trò chuyện..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full py-3 pl-12 pr-4 text-sm font-medium transition-all duration-300 bg-white border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none hover:border-blue-400"
            />
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto">
          {filteredConversations.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full px-4 text-center animate-fadeIn">
              <FaEnvelope className="mb-4 text-6xl text-gray-300" />
              <p className="text-sm font-semibold text-gray-500">
                Chưa có cuộc trò chuyện
              </p>
            </div>
          ) : (
            <div>
              {filteredConversations.map((conversation) => (
                <div
                  key={getConversationKey(conversation)}
                  onClick={() => {
                    handleSelectConversation(conversation);
                    setShowMobileChat(true); // ✅ Hiện chat trên mobile
                  }}
                  className={`
                    relative flex items-start gap-3 px-4 py-3 cursor-pointer transition-all duration-300 border-l-4
                    ${
                      activeConversation?.user.MaNgDung ===
                        conversation.user.MaNgDung &&
                      ((!activeConversation.property &&
                        !conversation.property) ||
                        activeConversation.property?.MaTTND ===
                          conversation.property?.MaTTND)
                        ? "bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-600 shadow-sm"
                        : "border-transparent hover:bg-gray-50"
                    }
                  `}
                >
                  {/* Avatar */}
                  <div className="relative flex-shrink-0">
                    <img
                      src={
                        conversation.user.AnhDaiDien ||
                        "/placeholder.svg?height=48&width=48"
                      }
                      alt=""
                      className="object-cover w-12 h-12 transition-transform duration-300 rounded-full shadow-md hover:scale-110"
                      onError={(e) => {
                        e.target.src = "/placeholder.svg?height=48&width=48";
                      }}
                    />
                    {onlineUsers[conversation.user.MaNgDung]?.isOnline &&
                      isConnected && (
                        <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full animate-pulse"></span>
                      )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between mb-1">
                      <h3 className="text-sm font-bold text-gray-900 truncate">
                        {conversation.user.HoTen ||
                          conversation.user.Email ||
                          "Người dùng"}
                      </h3>
                      <span className="ml-2 text-xs font-medium text-gray-500 whitespace-nowrap">
                        {conversation.lastMessage
                          ? formatTime(conversation.lastMessage.NgayGui)
                          : ""}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 mb-1">
                      {typingUsers[conversation.user.MaNgDung] ? (
                        <span className="text-xs italic font-semibold text-blue-600 animate-pulse">
                          đang nhập...
                        </span>
                      ) : (
                        <p className="text-sm text-gray-600 truncate">
                          {conversation.lastMessage?.NoiDung ||
                            "Chưa có tin nhắn"}
                        </p>
                      )}
                    </div>

                    {conversation.property && (
                      <div className="flex items-center gap-1 mb-1">
                        <FaHome className="text-xs text-gray-500" />
                        <span className="text-xs font-semibold text-gray-700 truncate">
                          {conversation.property.TieuDe}
                        </span>
                      </div>
                    )}

                    {conversation.unreadCount > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-2 text-xs font-bold text-white bg-red-500 rounded-full animate-pulse">
                        {conversation.unreadCount > 9
                          ? "9+"
                          : conversation.unreadCount}
                      </span>
                    )}
                  </div>

                  {/* Menu */}
                  <div className="relative flex-shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(
                          menuOpen === getConversationKey(conversation)
                            ? null
                            : getConversationKey(conversation)
                        );
                      }}
                      className="p-2 text-gray-400 transition-colors rounded-full hover:bg-gray-200 hover:text-gray-700"
                    >
                      <FaEllipsisV size={14} />
                    </button>

                    {menuOpen === getConversationKey(conversation) && (
                      <div className="absolute right-0 z-20 w-48 mt-2 bg-white border border-gray-200 shadow-2xl rounded-xl top-full animate-slideInTop">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (conversation.unreadCount > 0) {
                              markAsRead(
                                conversation.user.MaNgDung,
                                conversation.property?.MaTTND
                              );
                            }
                            setMenuOpen(null);
                          }}
                          className="flex items-center w-full gap-3 px-4 py-3 text-sm font-medium text-left text-gray-700 transition-colors hover:bg-blue-50 rounded-t-xl"
                        >
                          <FaEnvelopeOpen className="text-blue-500" />
                          {conversation.unreadCount > 0
                            ? "Đánh dấu đã đọc"
                            : "Đánh dấu chưa đọc"}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (
                              window.confirm(
                                "Bạn có chắc muốn xóa cuộc trò chuyện này?"
                              )
                            ) {
                              handleDeleteConversation(
                                conversation.user.MaNgDung,
                                conversation.property?.MaTTND
                              );
                            }
                          }}
                          className="flex items-center w-full gap-3 px-4 py-3 text-sm font-medium text-left text-red-600 transition-colors hover:bg-red-50 rounded-b-xl"
                        >
                          <FaTrash className="text-red-500" />
                          Xóa cuộc trò chuyện
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ===== RIGHT CHAT AREA ===== */}
      <div
        className={`
          flex flex-col flex-1 bg-white
          ${showMobileChat ? "flex" : "hidden md:flex"}
        `}
      >
        {activeConversation ? (
          <>
            {/* === CHAT HEADER === */}
            <div className="bg-white border-b border-gray-200 shadow-sm">
              {/* Row 1: Back Button (Mobile) + Avatar + Name + Status */}
              <div className="flex items-center justify-between px-5 py-4">
                <div className="flex items-center gap-4">
                  {/* ✅ BACK BUTTON - CHỈ HIỆN TRÊN MOBILE */}
                  <button
                    onClick={() => setShowMobileChat(false)}
                    className="flex items-center justify-center w-10 h-10 text-gray-700 transition-all duration-300 rounded-full md:hidden hover:bg-gray-100"
                  >
                    <svg
                      className="w-6 h-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 19l-7-7 7-7"
                      />
                    </svg>
                  </button>

                  {/* Avatar */}
                  <div className="relative">
                    <img
                      src={
                        activeConversation.user.AnhDaiDien ||
                        "/default-avatar.png"
                      }
                      alt={activeConversation.user.HoTen}
                      className="object-cover w-12 h-12 transition-transform duration-300 rounded-full shadow-md hover:scale-110"
                    />
                    {onlineUsers[activeConversation.user.MaNgDung]?.isOnline &&
                      isConnected && (
                        <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full animate-pulse"></span>
                      )}
                  </div>

                  {/* Name + Status */}
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">
                      {activeConversation.user.HoTen ||
                        activeConversation.user.Email}
                    </h3>
                    <p className="text-xs font-medium text-gray-500">
                      {userStatusText}
                    </p>
                  </div>
                </div>
              </div>

              {/* Row 2: Property Info */}
              {activeConversation.property && (
                <div className="flex items-center gap-3 px-5 py-3 transition-colors border-t border-gray-200 bg-gradient-to-r from-gray-50 to-blue-50 hover:from-blue-50 hover:to-indigo-50">
                  {activeConversation.property.HinhAnh &&
                    activeConversation.property.HinhAnh.length > 0 && (
                      <img
                        src={(() => {
                          const hinhAnh = activeConversation.property.HinhAnh;
                          if (Array.isArray(hinhAnh) && hinhAnh.length > 0) {
                            const firstImage = hinhAnh[0];
                            return firstImage.startsWith("http")
                              ? firstImage
                              : `${SERVER_URL}${firstImage}`;
                          }
                          if (typeof hinhAnh === "string") {
                            return hinhAnh.startsWith("http")
                              ? hinhAnh
                              : `${SERVER_URL}${hinhAnh}`;
                          }
                          return "";
                        })()}
                        alt={activeConversation.property.TieuDe}
                        className="flex-shrink-0 object-cover w-12 h-12 transition-transform duration-300 shadow-md rounded-xl hover:scale-110"
                        onError={(e) => {
                          e.target.style.display = "none";
                        }}
                      />
                    )}

                  <div className="flex-1 min-w-0">
                    <h4 className="mb-1 text-sm font-bold text-gray-900 truncate">
                      {activeConversation.property.TieuDe}
                    </h4>
                    <div className="flex items-center gap-2 text-xs text-gray-600">
                      {activeConversation.property.Gia && (
                        <span className="font-semibold text-blue-600">
                          {new Intl.NumberFormat("vi-VN", {
                            style: "currency",
                            currency: "VND",
                          }).format(activeConversation.property.Gia)}
                        </span>
                      )}
                      {activeConversation.property.DienTich && (
                        <>
                          <span>•</span>
                          <span>{activeConversation.property.DienTich} m²</span>
                        </>
                      )}
                      {activeConversation.property.DiaChi && (
                        <>
                          <span>•</span>
                          <span className="truncate">
                            {activeConversation.property.DiaChi}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() =>
                      navigate(
                        `/bat-dong-san/${activeConversation.property.MaTTND}`
                      )
                    }
                    className="px-4 py-2 text-xs font-bold text-white transition-all duration-300 rounded-lg shadow-md bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 hover:shadow-lg hover:scale-105 whitespace-nowrap"
                  >
                    Xem chi tiết
                  </button>
                </div>
              )}
            </div>

            {/* === MESSAGES AREA === */}
            <div className="flex-1 p-6 overflow-y-auto bg-gradient-to-br from-gray-50 to-blue-50">
              {displayedMessages.map((msg, index) => {
                const isMe = msg.MaNgMua === currentUser.MaNgDung;

                return (
                  <div
                    key={index}
                    className={`flex mb-4 items-start gap-3 animate-fadeIn ${
                      isMe ? "justify-end" : "justify-start"
                    }`}
                  >
                    {!isMe && (
                      <>
                        <div className="relative group">
                          <div className="max-w-md px-4 py-3 transition-all duration-300 bg-white border border-gray-200 shadow-md rounded-2xl hover:shadow-lg">
                            {msg.ReplyTo && (
                              <div className="pb-2 mb-2 text-xs border-b border-gray-300">
                                <div className="flex items-center gap-1 mb-1">
                                  <FaReply className="text-gray-500" />
                                  <span className="font-semibold text-gray-600">
                                    Trả lời
                                  </span>
                                </div>
                                <div className="italic text-gray-500 truncate">
                                  {msg.ReplyTo}
                                </div>
                              </div>
                            )}

                            {msg.HinhAnh && (
                              <SafeImage
                                src={msg.HinhAnh}
                                alt="Hình ảnh"
                                onClick={() =>
                                  window.open(
                                    msg.HinhAnh.startsWith("http")
                                      ? msg.HinhAnh
                                      : `${SERVER_URL}${msg.HinhAnh}`,
                                    "_blank"
                                  )
                                }
                                className="mb-2"
                              />
                            )}

                            {msg.Video && (
                              <div className="mb-2">
                                <SafeVideo src={msg.Video} />
                              </div>
                            )}

                            {msg.NoiDung && (
                              <p className="text-sm leading-relaxed text-gray-800">
                                {msg.NoiDung}
                              </p>
                            )}

                            <div className="flex items-center gap-1 mt-1">
                              <span className="text-xs text-gray-500">
                                {formatTime(msg.NgayGui)}
                              </span>
                              <MessageStatus
                                status={msg.TrangThaiGui}
                                isMe={isMe}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="relative flex-shrink-0 mt-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setMessageMenuOpen(
                                messageMenuOpen === msg.MaTN ? null : msg.MaTN
                              );
                            }}
                            className="p-2.5 text-gray-600 transition-all duration-300 bg-gray-100 rounded-full hover:bg-gray-200 hover:text-gray-800 hover:shadow-md hover:scale-110"
                          >
                            <FaEllipsisV size={14} />
                          </button>

                          {messageMenuOpen === msg.MaTN && (
                            <div className="absolute top-0 z-20 ml-2 bg-white border border-gray-200 shadow-2xl left-full rounded-xl w-44 animate-slideInRight">
                              <button
                                onClick={() => handleReplyMessage(msg)}
                                className="flex items-center w-full gap-3 px-4 py-3 text-sm font-medium text-left text-gray-700 transition-colors hover:bg-blue-50 rounded-t-xl"
                              >
                                <FaReply className="text-blue-500" />
                                <span>Trả lời</span>
                              </button>
                              <button
                                onClick={() => handleCopyMessage(msg)}
                                className="flex items-center w-full gap-3 px-4 py-3 text-sm font-medium text-left text-gray-700 transition-colors border-t border-gray-100 hover:bg-blue-50"
                              >
                                <FaCopy className="text-blue-500" />
                                <span>Sao chép</span>
                              </button>
                              <button
                                onClick={() => handleForwardMessage(msg)}
                                className="flex items-center w-full gap-3 px-4 py-3 text-sm font-medium text-left text-gray-700 transition-colors border-t border-gray-100 hover:bg-blue-50 rounded-b-xl"
                              >
                                <FaShare className="text-blue-500" />
                                <span>Chuyển tiếp</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    {isMe && (
                      <>
                        <div className="relative flex-shrink-0 mt-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setMessageMenuOpen(
                                messageMenuOpen === msg.MaTN ? null : msg.MaTN
                              );
                            }}
                            className="p-2.5 text-gray-600 transition-all duration-300 bg-gray-100 rounded-full hover:bg-gray-200 hover:text-gray-800 hover:shadow-md hover:scale-110"
                          >
                            <FaEllipsisV size={14} />
                          </button>

                          {messageMenuOpen === msg.MaTN && (
                            <div className="absolute top-0 z-20 mr-2 bg-white border border-gray-200 shadow-2xl right-full rounded-xl w-44 animate-slideInLeft">
                              <button
                                onClick={() => handleReplyMessage(msg)}
                                className="flex items-center w-full gap-3 px-4 py-3 text-sm font-medium text-left text-gray-700 transition-colors hover:bg-blue-50 rounded-t-xl"
                              >
                                <FaReply className="text-blue-500" />
                                <span>Trả lời</span>
                              </button>
                              <button
                                onClick={() => handleCopyMessage(msg)}
                                className="flex items-center w-full gap-3 px-4 py-3 text-sm font-medium text-left text-gray-700 transition-colors border-t border-gray-100 hover:bg-blue-50"
                              >
                                <FaCopy className="text-blue-500" />
                                <span>Sao chép</span>
                              </button>
                              <button
                                onClick={() => handleForwardMessage(msg)}
                                className="flex items-center w-full gap-3 px-4 py-3 text-sm font-medium text-left text-gray-700 transition-colors border-t border-gray-100 hover:bg-blue-50 rounded-b-xl"
                              >
                                <FaShare className="text-blue-500" />
                                <span>Chuyển tiếp</span>
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="relative group">
                          <div className="max-w-md px-4 py-3 text-white transition-all duration-300 shadow-md bg-gradient-to-r from-blue-600 to-indigo-600 rounded-2xl hover:shadow-lg hover:from-blue-700 hover:to-indigo-700">
                            {msg.ReplyTo && (
                              <div className="pb-2 mb-2 text-xs border-b border-blue-400">
                                <div className="flex items-center gap-1 mb-1">
                                  <FaReply className="text-blue-200" />
                                  <span className="font-semibold text-blue-100">
                                    Trả lời
                                  </span>
                                </div>
                                <div className="italic text-blue-100 truncate">
                                  {msg.ReplyTo}
                                </div>
                              </div>
                            )}

                            {msg.HinhAnh && (
                              <SafeImage
                                src={msg.HinhAnh}
                                alt="Hình ảnh"
                                onClick={() =>
                                  window.open(
                                    msg.HinhAnh.startsWith("http")
                                      ? msg.HinhAnh
                                      : `${SERVER_URL}${msg.HinhAnh}`,
                                    "_blank"
                                  )
                                }
                                className="mb-2"
                              />
                            )}

                            {msg.Video && (
                              <div className="mb-2">
                                <SafeVideo src={msg.Video} />
                              </div>
                            )}

                            {msg.NoiDung && (
                              <p className="text-sm leading-relaxed text-white">
                                {msg.NoiDung}
                              </p>
                            )}

                            <div className="flex items-center gap-1 mt-1">
                              <span className="text-xs text-blue-100">
                                {formatTime(msg.NgayGui)}
                              </span>
                              <MessageStatus
                                status={msg.TrangThaiGui}
                                isMe={isMe}
                              />
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}

              {activeConversation &&
                typingUsers[activeConversation.user.MaNgDung] && (
                  <TypingIndicator />
                )}

              <div ref={messagesEndRef} />
            </div>

            {/* === INPUT AREA === */}
            <div className="flex-shrink-0 p-4 bg-white border-t border-gray-200 shadow-lg">
              {(selectedImage || selectedVideo) && (
                <div className="flex gap-2 mb-3">
                  {selectedImage && (
                    <div className="relative">
                      <img
                        src={URL.createObjectURL(selectedImage)}
                        alt="Preview"
                        className="object-cover w-20 h-20 rounded-lg shadow-md"
                      />
                      <button
                        onClick={() => setSelectedImage(null)}
                        className="absolute p-1 text-white transition-all duration-300 bg-red-500 rounded-full shadow-md -top-2 -right-2 hover:bg-red-600 hover:scale-110"
                      >
                        <FaTimes size={12} />
                      </button>
                    </div>
                  )}
                  {selectedVideo && (
                    <div className="relative">
                      <video
                        src={URL.createObjectURL(selectedVideo)}
                        className="object-cover w-20 h-20 rounded-lg shadow-md"
                      />
                      <button
                        onClick={() => setSelectedVideo(null)}
                        className="absolute p-1 text-white transition-all duration-300 bg-red-500 rounded-full shadow-md -top-2 -right-2 hover:bg-red-600 hover:scale-110"
                      >
                        <FaTimes size={12} />
                      </button>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleSendMessage} className="space-y-3">
                {replyingTo && (
                  <div className="flex items-center justify-between p-3 transition-colors bg-blue-50 rounded-xl hover:bg-blue-100">
                    <div className="flex items-center gap-2 text-sm text-gray-700">
                      <FaReply className="text-blue-500" />
                      <div>
                        <div className="font-semibold text-blue-700">
                          Đang trả lời
                        </div>
                        <div className="max-w-xs text-gray-600 truncate">
                          {replyingTo.NoiDung}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      className="p-1 text-gray-500 transition-colors rounded-full hover:text-gray-700 hover:bg-gray-200"
                    >
                      <FaTimes size={14} />
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    placeholder="Nhập tin nhắn..."
                    value={newMessage}
                    onChange={handleMessageChange}
                    className="flex-1 px-4 py-3 text-sm font-medium transition-all duration-300 bg-gray-100 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 hover:border-blue-400"
                  />

                  <label className="flex items-center gap-2 px-4 py-3 text-sm font-bold text-gray-700 transition-all duration-300 bg-gray-100 border-2 border-gray-200 cursor-pointer rounded-xl hover:bg-blue-50 hover:border-blue-400 hover:text-blue-600">
                    <FaImage size={18} />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => setSelectedImage(e.target.files[0])}
                    />
                  </label>

                  <label className="flex items-center gap-2 px-4 py-3 text-sm font-bold text-gray-700 transition-all duration-300 bg-gray-100 border-2 border-gray-200 cursor-pointer rounded-xl hover:bg-blue-50 hover:border-blue-400 hover:text-blue-600">
                    <FaVideo size={18} />
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) => setSelectedVideo(e.target.files[0])}
                    />
                  </label>

                  <button
                    type="submit"
                    className="flex items-center gap-2 px-6 py-3 text-sm font-bold text-white transition-all duration-300 shadow-md rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 hover:shadow-lg hover:scale-105 active:scale-95"
                  >
                    <FaPaperPlane size={16} />
                    <span className="hidden sm:inline">Gửi</span>
                  </button>
                </div>
              </form>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center flex-1 bg-gradient-to-br from-gray-50 via-white to-blue-50 animate-fadeIn">
            <div className="flex items-center justify-center w-24 h-24 mb-6 rounded-full bg-gradient-to-br from-blue-100 to-indigo-100 animate-bounce">
              <FaEnvelope className="text-5xl text-blue-600" />
            </div>
            <h3 className="mb-2 text-xl font-bold text-gray-800">
              Chọn một cuộc trò chuyện
            </h3>
            <p className="text-sm font-medium text-gray-600">
              Chọn từ danh sách bên trái để bắt đầu nhắn tin
            </p>
          </div>
        )}
      </div>

      {/* Forward Modal */}
      {showForwardModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 animate-fadeIn">
          <div className="w-full max-w-md p-6 bg-white shadow-2xl rounded-2xl animate-scaleIn">
            <h3 className="mb-6 text-xl font-bold text-gray-900">
              Chuyển tiếp tin nhắn
            </h3>
            <div className="mb-4 space-y-2 overflow-y-auto max-h-64">
              {conversations.map((conv) => (
                <button
                  key={getConversationKey(conv)}
                  onClick={() => handleSendForward(conv)}
                  className="flex items-center w-full gap-3 p-3 text-left transition-all duration-300 border-2 border-gray-200 rounded-xl hover:bg-blue-50 hover:border-blue-400"
                >
                  <img
                    src={
                      conv.user.AnhDaiDien ||
                      "/placeholder.svg?height=40&width=40"
                    }
                    alt=""
                    className="object-cover w-12 h-12 rounded-full shadow-md"
                  />
                  <div className="flex-1">
                    <div className="text-sm font-bold text-gray-900">
                      {conv.user.HoTen || conv.user.Email}
                    </div>
                    {conv.property && (
                      <div className="text-xs text-gray-600">
                        {conv.property.TieuDe}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                setShowForwardModal(false);
                setForwardingMessage(null);
              }}
              className="w-full px-6 py-3 text-sm font-bold text-gray-700 transition-all duration-300 border-2 border-gray-300 rounded-xl hover:bg-gray-100 hover:border-gray-400"
            >
              Hủy
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default MessageCenter;
