"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import axios from "axios";
import {
  FaMapMarkerAlt,
  FaRulerCombined,
  FaCalendarAlt,
  FaEye,
  FaHeart,
  FaRegHeart,
  FaPhone,
  FaChevronLeft,
  FaChevronRight,
  FaShareAlt,
  FaCommentDots,
  FaCheckCircle,
  FaFileAlt,
  FaTimes,
  FaEnvelope, // Thêm icon này
} from "react-icons/fa";
import { useAuth } from "../context/AuthContext";
import locationService from "../services/locationService";
//import ChatBox from "./ChatBox"; // Giữ comment nếu bạn không dùng ChatBox modal
import GoogleMapComponent from "./GoogleMapComponent";
import { loadPlanningData } from "../utils/planningDataLoader";
import PromotionalPopup from "./PromotionalPopup";

const API_URL = "http://localhost:5000/api";
const SERVER_URL = "http://localhost:5000";

const PropertyDetail = () => {
  const { id } = useParams();
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  // --- STATE TỔNG HỢP ---
  const [property, setProperty] = useState(null);
  const [seller, setSeller] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [locationNames, setLocationNames] = useState({});
  const [mapCoordinates, setMapCoordinates] = useState({
    lat: 10.8231,
    lng: 106.6297,
  });

  // State cho Media (Ảnh/Video) & Zoom - Từ Code cũ của bạn
  const sliderRef = useRef(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [mediaItems, setMediaItems] = useState([]); // Chứa cả ảnh và video
  const [showFullscreenImage, setShowFullscreenImage] = useState(false);
  const [fullscreenImageIndex, setFullscreenImageIndex] = useState(0);
  const [fullscreenMediaType, setFullscreenMediaType] = useState("property"); // 'property' hoặc 'document'
  const [imageZoom, setImageZoom] = useState(1);
  const [imagePosition, setImagePosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [slideDirection, setSlideDirection] = useState("right");

  // State cho Tài liệu pháp lý
  const [currentDocumentImageIndex, setCurrentDocumentImageIndex] = useState(0);
  const [showDocumentImages, setShowDocumentImages] = useState(false);

  // State cho tính năng mới (Upstream)
  const [planningData, setPlanningData] = useState(null);
  const [showPromotionalPopup, setShowPromotionalPopup] = useState(false);
  const [sellerStats, setSellerStats] = useState({
    propertyCount: 0,
    joinDate: null,
  });
  const [showFullPhone, setShowFullPhone] = useState(false);
  // const [suggestedMessage, setSuggestedMessage] = useState(""); // Dùng nếu bật ChatBox modal

  // State cho Share modal
  const [showShareModal, setShowShareModal] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  // --- HELPER FUNCTIONS ---
  const getFullAddress = (property) => {
    if (!property) return "";
    const addressParts = [];
    if (property.DiaChi) addressParts.push(property.DiaChi);
    if (locationNames.ward) addressParts.push(locationNames.ward);
    if (locationNames.district) addressParts.push(locationNames.district);
    if (locationNames.province) addressParts.push(locationNames.province);
    return addressParts.join(", ");
  };

  const formatPrice = (price) => {
    if (price >= 1000000000) {
      return (price / 1000000000).toFixed(1) + " tỷ";
    } else if (price >= 1000000) {
      return (price / 1000000).toFixed(0) + " triệu";
    }
    return price.toLocaleString() + " VNĐ";
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  // --- EFFECTS ---
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  // Fetch Property Detail & Seller Stats (Hợp nhất Logic)
  useEffect(() => {
    const fetchPropertyDetail = async () => {
      if (!id) {
        setError("Không tìm thấy ID bất động sản");
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        const response = await axios.get(`${API_URL}/properties/${id}`);

        if (!response.data) {
          setError("Không tìm thấy thông tin bất động sản");
          setLoading(false);
          return;
        }

        const propData = response.data;
        setProperty(propData);

        // Xử lý tọa độ
        if (propData.ToaDoVN2000) {
          try {
            const parsedCoordinates = JSON.parse(propData.ToaDoVN2000);
            propData.ToaDoVN2000 = parsedCoordinates;
          } catch (e) {
            console.error("Error parsing ToaDoVN2000:", e);
          }
        }

        if (propData.GPS_Lat && propData.GPS_Lng) {
          setMapCoordinates({
            lat: parseFloat(propData.GPS_Lat),
            lng: parseFloat(propData.GPS_Lng),
          });
        } else if (propData.ToaDoVN2000?.wgs84Coordinates?.length > 0) {
          setMapCoordinates(propData.ToaDoVN2000.wgs84Coordinates[0]);
        }

        // Fetch Seller Info & Stats (Logic mới từ Upstream)
        if (propData.MaNgDung) {
          try {
            const token = localStorage.getItem("token");
            const headers = token ? { Authorization: `Bearer ${token}` } : {};
            const sellerResponse = await axios.get(
              `${API_URL}/users/${propData.MaNgDung}`,
              { headers }
            );

            if (sellerResponse.data.MaNgDung !== currentUser?.MaNgDung) {
              setSeller(sellerResponse.data);
            } else {
              setSeller({
                ...sellerResponse.data,
                HoTen: sellerResponse.data.HoTen + " (Bạn)",
              });
            }

            // Lấy thống kê người bán
            try {
              const propertiesResponse = await axios.get(
                `${API_URL}/properties`
              );
              let allProperties = [];
              if (Array.isArray(propertiesResponse.data)) {
                allProperties = propertiesResponse.data;
              } else if (propertiesResponse.data?.data) {
                allProperties = propertiesResponse.data.data;
              }

              const sellerProperties = allProperties.filter(
                (p) => String(p.MaNgDung) === String(propData.MaNgDung)
              );

              let oldestDate = null;
              if (sellerProperties.length > 0) {
                const dates = sellerProperties
                  .filter((p) => p.NgayTao)
                  .map((p) => new Date(p.NgayTao))
                  .filter((d) => !isNaN(d.getTime()));

                if (dates.length > 0) {
                  oldestDate = new Date(Math.min(...dates));
                }
              }

              setSellerStats({
                propertyCount: sellerProperties.length,
                joinDate: oldestDate,
              });
            } catch (err) {
              console.error("Lỗi khi lấy thống kê seller:", err);
            }
          } catch (error) {
            console.error("Lỗi khi lấy thông tin người bán:", error);
          }
        }

        // Load địa điểm và quy hoạch (Logic mới từ Upstream)
        const locationData = await fetchLocationNames(propData);
        if (locationData.province && locationData.district) {
          const planning = await loadPlanningData(
            locationData.province,
            locationData.district
          );
          setPlanningData(planning);
        } else {
          setPlanningData(null);
        }

        setLoading(false);

        // Lưu lịch sử xem - Improved Error Handling
        if (currentUser) {
          try {
            const token = localStorage.getItem("token");
            await axios.post(
              `${API_URL}/recommendations/view-history`,
              { propertyId: id },
              {
                headers: { Authorization: `Bearer ${token}` },
                timeout: 5000,
              }
            );
            console.log("✅ View history saved successfully");
          } catch (error) {
            //  Chỉ log warning, không throw error (silent fail)
            if (error.response?.status === 500) {
              console.warn("⚠️ View history already exists or database error");
            } else {
              console.warn("⚠️ Failed to save view history:", error.message);
            }
            //  KHÔNG ảnh hưởng UX, page vẫn load bình thường
          }
        }
      } catch (error) {
        console.error("Lỗi khi lấy thông tin chi tiết:", error);
        setError("Không thể tải thông tin bất động sản");
        setLoading(false);
      }
    };

    fetchPropertyDetail();
  }, [id, currentUser]); // Added currentUser dependency

  // Combine Media (Ảnh + Video)
  useEffect(() => {
    if (property) {
      const items = [];
      if (property.HinhAnh && property.HinhAnh.length > 0) {
        property.HinhAnh.forEach((img) =>
          items.push({ type: "image", url: img })
        );
      }
      if (property.VideoThuaDat) {
        items.push({ type: "video", url: property.VideoThuaDat });
      }
      setMediaItems(items);
    }
  }, [property]);

  // Check Favorite
  useEffect(() => {
    const checkFavoriteStatus = async () => {
      if (!currentUser || !id) return;
      try {
        const token = localStorage.getItem("token");
        const response = await axios.get(`${API_URL}/favorites/check/${id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setIsFavorite(response.data.isFavorite);
      } catch (error) {
        console.error("Error checking favorite status:", error);
      }
    };
    checkFavoriteStatus();
  }, [id, currentUser]);

  // Promotional Popup Logic
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!currentUser && !token) {
      const timer = setTimeout(() => {
        const tokenCheck = localStorage.getItem("token");
        if (!tokenCheck) setShowPromotionalPopup(true);
      }, 500);
      return () => clearTimeout(timer);
    } else {
      setShowPromotionalPopup(false);
    }
  }, [currentUser]);

  // Reset Index on Media Change
  useEffect(() => {
    if (
      mediaItems &&
      mediaItems.length > 0 &&
      currentImageIndex >= mediaItems.length
    ) {
      setCurrentImageIndex(0);
    }
  }, [mediaItems, currentImageIndex]);

  // Keyboard Nav for Fullscreen
  useEffect(() => {
    const handleKeyPress = (e) => {
      if (!showFullscreenImage) return;
      if (e.key === "Escape") closeFullscreen();
      if (e.key === "ArrowLeft") handleFullscreenPrev();
      if (e.key === "ArrowRight") handleFullscreenNext();
    };
    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
  }, [showFullscreenImage, fullscreenImageIndex, fullscreenMediaType]);

  // --- HANDLERS ---

  const fetchLocationNames = async (property) => {
    try {
      const locationNamesObj = {};
      if (property.MaTinh) {
        const provinces = await locationService.getProvinces();
        const province = provinces.find(
          (p) => p.MaTinh === parseInt(property.MaTinh)
        );
        if (province) {
          locationNamesObj.province = province.TenTinh;
          if (property.MaHuyen) {
            const districts = await locationService.getDistricts(
              property.MaTinh
            );
            const district = districts.find(
              (d) => d.MaHuyen === parseInt(property.MaHuyen)
            );
            if (district) {
              locationNamesObj.district = district.TenHuyen;
              if (property.MaXa) {
                const wards = await locationService.getWards(property.MaHuyen);
                const ward = wards.find(
                  (w) => w.MaXa === parseInt(property.MaXa)
                );
                if (ward) locationNamesObj.ward = ward.TenXa;
              }
            }
          }
        }
      }
      setLocationNames(locationNamesObj);
      return locationNamesObj;
    } catch (error) {
      console.error("Lỗi khi lấy thông tin địa điểm:", error);
      return {};
    }
  };

  const handlePrevImage = () => {
    if (mediaItems.length > 0) {
      setSlideDirection("left");
      setCurrentImageIndex((prev) =>
        prev === 0 ? mediaItems.length - 1 : prev - 1
      );
    }
  };

  const handleNextImage = () => {
    if (mediaItems.length > 0) {
      setSlideDirection("right");
      setCurrentImageIndex((prev) =>
        prev === mediaItems.length - 1 ? 0 : prev + 1
      );
    }
  };

  const openFullscreen = (index, type = "property") => {
    setFullscreenImageIndex(index);
    setFullscreenMediaType(type);
    setShowFullscreenImage(true);
    document.body.style.overflow = "hidden";
  };

  const closeFullscreen = () => {
    setShowFullscreenImage(false);
    document.body.style.overflow = "unset";
    resetZoom();
  };

  // Zoom & Drag Logic
  const resetZoom = () => {
    setImageZoom(1);
    setImagePosition({ x: 0, y: 0 });
    setIsDragging(false);
  };

  const handleZoomIn = () => setImageZoom((prev) => Math.min(prev + 0.25, 3));
  const handleZoomOut = () => {
    setImageZoom((prev) => Math.max(prev - 0.25, 1));
    if (imageZoom <= 1.25) setImagePosition({ x: 0, y: 0 });
  };

  const handleMouseDown = (e) => {
    if (imageZoom > 1) {
      setIsDragging(true);
      setDragStart({
        x: e.clientX - imagePosition.x,
        y: e.clientY - imagePosition.y,
      });
    }
  };

  const handleMouseMove = (e) => {
    if (isDragging) {
      setImagePosition({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      });
    }
  };

  const handleMouseUp = () => setIsDragging(false);
  const handleWheel = (e) => {
    if (
      fullscreenMediaType === "property" &&
      mediaItems[fullscreenImageIndex]?.type === "image"
    ) {
      e.preventDefault();
      e.deltaY < 0 ? handleZoomIn() : handleZoomOut();
    }
  };

  // Chat & Contact Handlers
  const handleOpenChat = async () => {
    if (!currentUser) {
      navigate("/auth");
      return;
    }
    try {
      const token = localStorage.getItem("token");
      const conversationResponse = await axios.post(
        `${API_URL}/messages/conversations`,
        {
          user2: seller?.MaNgDung || property.MaNgDung,
          propertyId: property.MaTTND,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const convId = conversationResponse.data.property
        ? `u${conversationResponse.data.user.MaNgDung}-p${conversationResponse.data.property.MaTTND}`
        : `u${conversationResponse.data.user.MaNgDung}`;
      navigate(`/tin-nhan/${convId}`, {
        state: { conversation: conversationResponse.data },
      });
    } catch (error) {
      console.error("Lỗi tạo cuộc trò chuyện:", error);
      alert("Lỗi khi mở khung nhắn tin.");
    }
  };

  const handleSuggestedMessageClick = (message) => {
    // Logic: Có thể lưu message vào local storage hoặc context rồi navigate
    // Ở đây ta gọi handleOpenChat và giả định người dùng sẽ paste tin nhắn
    // Hoặc mở rộng logic ChatBox nếu bạn dùng Modal
    // setSuggestedMessage(message);
    handleOpenChat();
  };

  const togglePhoneDisplay = () => setShowFullPhone(!showFullPhone);

  const handleContactClick = (platform) => {
    if (platform === "zalo" && seller?.SDT) {
      const zaloUrl = `https://zalo.me/${seller.SDT.replace(/\s/g, "")}`;
      window.open(zaloUrl, "_blank");
    }
  };

  const toggleFavorite = async () => {
    if (!currentUser) {
      navigate("/auth");
      return;
    }
    try {
      const token = localStorage.getItem("token");
      if (isFavorite) {
        await axios.delete(`${API_URL}/favorites/${id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setIsFavorite(false);
      } else {
        await axios.post(
          `${API_URL}/favorites/${id}`,
          {},
          { headers: { Authorization: `Bearer ${token}` } }
        );
        setIsFavorite(true);
      }
    } catch (error) {
      console.error("Error toggling favorite:", error);
    }
  };

  // Share Handlers
  const handleShare = () => setShowShareModal(true);
  const copyToClipboard = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };
  const shareToFacebook = () =>
    window.open(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
        window.location.href
      )}`,
      "_blank"
    );
  const shareToTwitter = () =>
    window.open(
      `https://twitter.com/intent/tweet?url=${encodeURIComponent(
        window.location.href
      )}`,
      "_blank"
    );
  const shareToZalo = () =>
    window.open(
      `https://zalo.me/share?url=${encodeURIComponent(window.location.href)}`,
      "_blank"
    );

  // Fullscreen Navigation Handlers
  const handleFullscreenPrev = () => {
    setSlideDirection("left");
    const items =
      fullscreenMediaType === "property" ? mediaItems : property.HinhAnhGiayTo;
    setFullscreenImageIndex((prev) =>
      prev === 0 ? items.length - 1 : prev - 1
    );
  };
  const handleFullscreenNext = () => {
    setSlideDirection("right");
    const items =
      fullscreenMediaType === "property" ? mediaItems : property.HinhAnhGiayTo;
    setFullscreenImageIndex((prev) =>
      prev === items.length - 1 ? 0 : prev + 1
    );
  };

  // Document Image Handlers
  const handlePrevDocumentImage = () =>
    setCurrentDocumentImageIndex((prev) =>
      prev === 0 ? property.HinhAnhGiayTo.length - 1 : prev - 1
    );
  const handleNextDocumentImage = () =>
    setCurrentDocumentImageIndex((prev) =>
      prev === property.HinhAnhGiayTo.length - 1 ? 0 : prev + 1
    );

  // --- RENDER ---
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 border-4 border-blue-600 rounded-full border-t-transparent animate-spin"></div>
          <p className="text-gray-600">Đang tải thông tin bất động sản...</p>
        </div>
      </div>
    );
  }

  if (error || !property) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-center">
          <p className="mb-4 text-red-600">
            {error || "Không tìm thấy thông tin."}
          </p>
          <Link
            to="/bat-dong-san"
            className="px-6 py-2 text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            Quay lại danh sách
          </Link>
        </div>
      </div>
    );
  }

  const boundary = property.ToaDoVN2000?.wgs84Coordinates || null;
  const area = property.ToaDoVN2000?.area || property.DienTich;

  return (
    <div className="min-h-screen bg-gray-50">
      {showPromotionalPopup && (
        <PromotionalPopup onClose={() => setShowPromotionalPopup(false)} />
      )}

      <div className="pt-20">
        {/* Breadcrumb */}
        <div className="px-4 py-3 mx-auto bg-white border-b max-w-7xl animate-fadeIn">
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Link to="/" className="transition-colors hover:text-blue-600">
              Trang chủ
            </Link>
            <span>&gt;</span>
            <Link
              to="/bat-dong-san"
              className="transition-colors hover:text-blue-600"
            >
              Bất động sản
            </Link>
            <span>&gt;</span>
            <span className="text-gray-900">
              {property?.TieuDe || `Bất động sản #${id}`}
            </span>
          </div>
        </div>

        {/* Main Content */}
        <div className="px-4 py-6 mx-auto max-w-7xl">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* LEFT COLUMN: Main Info (2/3) */}
            <div className="space-y-6 lg:col-span-2">
              {/* Media Slider (Ảnh + Video) - Code Stashed (Giữ tính năng Zoom/Video) */}
              <div className="overflow-hidden transition-all duration-300 bg-white shadow-lg rounded-xl hover:shadow-xl animate-fadeInUp">
                <div
                  className="relative bg-gray-900 aspect-video"
                  ref={sliderRef}
                >
                  {mediaItems &&
                  mediaItems.length > 0 &&
                  mediaItems[currentImageIndex] ? (
                    <div
                      key={currentImageIndex}
                      className="relative w-full h-full"
                    >
                      {mediaItems[currentImageIndex].type === "image" ? (
                        <div
                          className="w-full h-full cursor-pointer animate-fadeIn"
                          onClick={() =>
                            openFullscreen(currentImageIndex, "property")
                          }
                        >
                          <img
                            src={`${SERVER_URL}${mediaItems[currentImageIndex].url}`}
                            alt={`Media ${currentImageIndex + 1}`}
                            className="object-cover w-full h-full transition-transform hover:scale-105"
                            onError={(e) => {
                              e.target.src =
                                "/placeholder.svg?height=500&width=800";
                            }}
                          />
                          <div className="absolute inset-0 flex items-center justify-center transition-opacity bg-black bg-opacity-0 opacity-0 hover:bg-opacity-20 hover:opacity-100">
                            <span className="px-4 py-2 text-sm text-white bg-black rounded-lg bg-opacity-60">
                              Click để xem lớn
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div
                          className="w-full h-full cursor-pointer animate-fadeIn"
                          onClick={() =>
                            openFullscreen(currentImageIndex, "property")
                          }
                        >
                          <video
                            src={`${SERVER_URL}${mediaItems[currentImageIndex].url}#t=1`}
                            className="object-cover w-full h-full"
                            muted
                            playsInline
                            preload="metadata"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-20 hover:bg-opacity-40">
                            <div className="flex flex-col items-center gap-2">
                              <svg
                                className="w-16 h-16 text-white"
                                fill="currentColor"
                                viewBox="0 0 20 20"
                              >
                                <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
                              </svg>
                              <span className="px-4 py-2 text-sm text-white bg-black rounded-lg bg-opacity-60">
                                Click để xem video
                              </span>
                            </div>
                          </div>
                          <div className="absolute px-3 py-1 text-xs font-bold text-white bg-red-600 rounded top-4 left-4">
                            VIDEO
                          </div>
                        </div>
                      )}

                      {/* Navigation */}
                      {mediaItems.length > 1 && (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePrevImage();
                            }}
                            className="absolute p-2 text-white transition-all transform -translate-y-1/2 bg-black rounded-full opacity-50 left-4 top-1/2 bg-opacity-30 hover:bg-opacity-60 hover:scale-110"
                          >
                            <FaChevronLeft size={20} />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleNextImage();
                            }}
                            className="absolute p-2 text-white transition-all transform -translate-y-1/2 bg-black rounded-full opacity-50 right-4 top-1/2 bg-opacity-30 hover:bg-opacity-60 hover:scale-110"
                          >
                            <FaChevronRight size={20} />
                          </button>
                          <div className="absolute px-3 py-1 text-sm text-white bg-black rounded-full bottom-4 right-4 bg-opacity-60">
                            {currentImageIndex + 1}/{mediaItems.length}
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <img
                      src="/placeholder.svg?height=500&width=800"
                      alt="Không có media"
                      className="object-cover w-full h-full"
                    />
                  )}
                </div>
              </div>

              {/* Property Info */}
              <div className="p-6 transition-all duration-300 bg-white shadow-lg rounded-xl hover:shadow-xl animate-fadeInUp">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex-1">
                    <h1 className="mb-2 text-2xl font-bold text-gray-900 md:text-3xl">
                      {property.TieuDe}
                    </h1>
                    {property.TrangThaiXacThuc === "đã xác thực" && (
                      <div className="inline-flex items-center gap-2 px-3 py-1 text-sm text-green-700 bg-green-100 rounded-full">
                        <FaCheckCircle /> <span>Đã xác thực</span>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 ml-4">
                    <button
                      onClick={handleShare}
                      className="flex items-center justify-center gap-2 px-4 py-2 text-gray-700 transition-all bg-white border border-gray-300 rounded-lg hover:bg-gray-50 hover:scale-105"
                      title="Chia sẻ"
                    >
                      <FaShareAlt />
                    </button>
                    <button
                      onClick={toggleFavorite}
                      className={`flex items-center justify-center gap-2 px-4 py-2 transition-all rounded-lg hover:scale-105 ${
                        isFavorite
                          ? "bg-red-100 text-red-600 border border-red-300"
                          : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
                      }`}
                      title={isFavorite ? "Bỏ yêu thích" : "Yêu thích"}
                    >
                      {isFavorite ? <FaHeart /> : <FaRegHeart />}
                    </button>
                  </div>
                </div>

                <p className="flex items-center gap-2 mb-4 text-gray-600">
                  <FaMapMarkerAlt className="text-red-500" />{" "}
                  {getFullAddress(property)}
                </p>

                <div className="flex flex-wrap items-center gap-4 mb-4">
                  <div className="text-3xl font-bold text-red-600">
                    {formatPrice(property.Gia)}
                  </div>
                  <div className="flex items-center gap-2 px-4 py-2 text-gray-700 bg-gray-100 rounded-lg">
                    <FaRulerCombined />
                    <span className="font-semibold">
                      {property.DienTich} m²
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-sm text-gray-600">
                  <div className="flex items-center gap-2">
                    <FaCalendarAlt />
                    <span>Đăng: {formatDate(property.NgayTao)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <FaEye />
                    <span>{property.SoLuotXem || 0} lượt xem</span>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      property.TrangThai === "đang bán"
                        ? "bg-green-100 text-green-700"
                        : property.TrangThai === "cho thuê"
                        ? "bg-blue-100 text-blue-700"
                        : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {property.TrangThai}
                  </span>
                </div>
              </div>

              {/* Description */}
              <div className="p-6 transition-all duration-300 bg-white shadow-lg rounded-xl hover:shadow-xl animate-fadeInUp">
                <h2 className="mb-4 text-xl font-bold text-gray-900">
                  Mô tả chi tiết
                </h2>
                <div className="text-gray-700 whitespace-pre-line">
                  {property.MoTa || (
                    <p className="text-gray-400">Không có mô tả chi tiết.</p>
                  )}
                </div>
              </div>

              {/* Document Images */}
              {property.HinhAnhGiayTo && property.HinhAnhGiayTo.length > 0 && (
                <div className="p-6 transition-all duration-300 bg-white shadow-lg rounded-xl hover:shadow-xl animate-fadeInUp">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="flex items-center gap-2 text-xl font-bold text-gray-900">
                      <FaFileAlt className="text-yellow-600" /> Giấy tờ pháp lý
                    </h2>
                    <button
                      onClick={() => setShowDocumentImages(!showDocumentImages)}
                      className="px-4 py-2 text-sm text-blue-600 transition-all border border-blue-600 rounded-lg hover:bg-blue-600 hover:text-white"
                    >
                      {showDocumentImages ? "Ẩn giấy tờ" : "Xem giấy tờ"}
                    </button>
                  </div>
                  {showDocumentImages && (
                    <div className="mt-4 animate-scaleIn">
                      <div
                        className="relative mb-4 cursor-pointer aspect-video"
                        onClick={() =>
                          openFullscreen(currentDocumentImageIndex, "document")
                        }
                      >
                        <img
                          src={`${SERVER_URL}${property.HinhAnhGiayTo[currentDocumentImageIndex]}`}
                          alt={`Giấy tờ ${currentDocumentImageIndex + 1}`}
                          className="object-cover w-full h-full transition-transform rounded-lg hover:scale-105"
                          onError={(e) => {
                            e.target.src =
                              "/placeholder.svg?height=500&width=800";
                          }}
                        />
                        <div className="absolute inset-0 flex items-center justify-center transition-opacity bg-black bg-opacity-0 rounded-lg opacity-0 hover:bg-opacity-20 hover:opacity-100">
                          <span className="px-4 py-2 text-sm text-white bg-black rounded-lg bg-opacity-60">
                            Click để xem lớn
                          </span>
                        </div>
                        {property.HinhAnhGiayTo.length > 1 && (
                          <>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePrevDocumentImage();
                              }}
                              className="absolute p-2 text-white transition-all transform -translate-y-1/2 bg-black rounded-full opacity-50 left-4 top-1/2 bg-opacity-30 hover:bg-opacity-60"
                            >
                              <FaChevronLeft size={20} />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleNextDocumentImage();
                              }}
                              className="absolute p-2 text-white transition-all transform -translate-y-1/2 bg-black rounded-full opacity-50 right-4 top-1/2 bg-opacity-30 hover:bg-opacity-60"
                            >
                              <FaChevronRight size={20} />
                            </button>
                            <div className="absolute px-3 py-1 text-sm text-white bg-black rounded-full bottom-4 right-4 bg-opacity-60">
                              {currentDocumentImageIndex + 1}/
                              {property.HinhAnhGiayTo.length}
                            </div>
                          </>
                        )}
                      </div>
                      <div className="flex gap-2 overflow-x-auto">
                        {property.HinhAnhGiayTo.map((image, index) => (
                          <div
                            key={index}
                            onClick={() => setCurrentDocumentImageIndex(index)}
                            className={`flex-shrink-0 w-20 h-20 cursor-pointer rounded-lg overflow-hidden border-2 transition-all ${
                              index === currentDocumentImageIndex
                                ? "border-blue-600 scale-105"
                                : "border-gray-300 hover:border-blue-400"
                            }`}
                          >
                            <img
                              src={`${SERVER_URL}${image}`}
                              alt={`Giấy tờ ${index + 1}`}
                              className="object-cover w-full h-full"
                              onError={(e) => {
                                e.target.src =
                                  "/placeholder.svg?height=80&width=80";
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Map */}
              <div className="p-6 transition-all duration-300 bg-white shadow-lg rounded-xl hover:shadow-xl animate-fadeInUp">
                <h2 className="mb-4 text-xl font-bold text-gray-900">
                  Vị trí trên bản đồ
                </h2>
                <div className="overflow-hidden rounded-lg">
                  <GoogleMapComponent
                    center={
                      boundary?.[0] ||
                      (() => {
                        // ✅ Validate và convert coordinates
                        const lat = Number(
                          property.GPS_Lat || property.ToaDoX || 10.8231
                        );
                        const lng = Number(
                          property.GPS_Lng || property.ToaDoY || 106.6297
                        );

                        // ✅ Check valid coordinates
                        if (
                          !isNaN(lat) &&
                          !isNaN(lng) &&
                          isFinite(lat) &&
                          isFinite(lng) &&
                          lat >= -90 &&
                          lat <= 90 &&
                          lng >= -180 &&
                          lng <= 180 &&
                          lat !== 0 &&
                          lng !== 0
                        ) {
                          return { lat, lng };
                        }

                        // ✅ Fallback: TP.HCM center
                        return { lat: 10.8231, lng: 106.6297 };
                      })()
                    }
                    zoom={property.ToaDoVN2000?.wgs84Coordinates ? 18 : 15}
                    propertyBoundary={boundary}
                    propertyArea={area}
                    planningData={planningData}
                    height="500px"
                    showControls={true}
                    showMode="property"
                    propertyProvince={property.MaTinh}
                    propertyDistrict={property.MaHuyen}
                  />
                </div>
                <p className="flex items-center gap-2 mt-4 text-sm text-gray-600">
                  <FaMapMarkerAlt className="text-red-500" />{" "}
                  {getFullAddress(property)}
                </p>
              </div>
            </div>

            {/* RIGHT COLUMN: Sidebar (1/3) - OPTIMIZED COMPACT VERSION */}
            <div className="space-y-4 lg:col-span-1">
              {/* Seller Info Card - Compact Horizontal Layout */}
              <div className="sticky transition-all duration-300 top-24 animate-fadeInUp">
                <div className="overflow-hidden bg-white shadow-lg rounded-xl hover:shadow-xl">
                  {/* Header Badge - Compact */}
                  <div className="px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600">
                    <h3 className="text-xs font-bold tracking-wider text-center text-white uppercase">
                      Thông tin môi giới
                    </h3>
                  </div>

                  {/* Profile Section - HORIZONTAL LAYOUT (Avatar + Name + Type) */}
                  <div className="flex items-center gap-4 px-4 py-4">
                    {/* Avatar with Badge */}
                    <div className="relative flex-shrink-0 transition-transform duration-300 group hover:scale-105">
                      <img
                        src={
                          seller?.AnhDaiDien ||
                          "/placeholder.svg?height=80&width=80"
                        }
                        alt={seller?.HoTen || "Người bán"}
                        className="object-cover w-16 h-16 transition-all duration-300 border-4 border-gray-100 rounded-full shadow-md"
                        onError={(e) => {
                          e.target.src = "/placeholder.svg?height=80&width=80";
                        }}
                      />
                      {/* Verified Badge */}
                      {seller?.TrangThaiXacThuc === "đã xác thực" && (
                        <div className="absolute bottom-0 right-0 flex items-center justify-center w-5 h-5 bg-green-500 border-2 border-white rounded-full shadow-lg">
                          <FaCheckCircle className="text-xs text-white" />
                        </div>
                      )}
                    </div>

                    {/* Name + Type (Vertical Stack) */}
                    <div className="flex-1 min-w-0">
                      <h2 className="text-base font-bold text-gray-900 truncate transition-colors hover:text-blue-600">
                        {seller?.HoTen || "Người bán"}
                      </h2>
                      <span className="inline-block px-2 py-0.5 mt-1 text-xs font-semibold text-blue-700 rounded-full bg-blue-50">
                        {seller?.LoaiTaiKhoan || "Người dùng"}
                      </span>
                    </div>
                  </div>

                  {/* Content Area - Reduced Spacing */}
                  <div className="px-4 pb-4">
                    {/* View Profile Link - Compact */}
                    <Link
                      to={`/profile/${seller?.MaNgDung}`}
                      className="flex items-center justify-center gap-2 px-4 py-2 mb-3 text-sm font-medium text-blue-600 transition-all duration-300 border border-blue-200 rounded-lg hover:bg-blue-50 hover:border-blue-300 hover:scale-105 group"
                    >
                      <span>Xem trang cá nhân</span>
                      <svg
                        className="w-4 h-4 transition-transform group-hover:translate-x-1"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                    </Link>

                    {/* Phone Button - Compact Gradient */}
                    {seller?.SDT && (
                      <button
                        className="relative flex items-center justify-center w-full gap-2 py-3 mb-3 overflow-hidden font-bold text-white transition-all duration-300 rounded-lg shadow-md group bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 hover:shadow-lg hover:scale-105"
                        onClick={togglePhoneDisplay}
                      >
                        <div className="absolute inset-0 transition-opacity duration-300 opacity-0 bg-gradient-to-r from-white/20 to-transparent group-hover:opacity-100"></div>
                        <FaPhone className="relative" />
                        <span className="relative">
                          {showFullPhone
                            ? seller.SDT
                            : seller.SDT.slice(0, -4) + "****"}
                        </span>
                        <span className="absolute text-[10px] font-semibold text-green-100 top-1 right-2">
                          {showFullPhone ? "Ẩn số" : "Hiện số"}
                        </span>
                      </button>
                    )}

                    {/* Contact Buttons - Compact Grid */}
                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <button
                        className="relative flex items-center justify-center gap-2 py-2.5 overflow-hidden text-sm font-semibold text-white transition-all duration-300 shadow-md group rounded-lg bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 hover:shadow-lg hover:scale-105"
                        onClick={handleOpenChat}
                      >
                        <div className="absolute inset-0 transition-opacity duration-300 opacity-0 bg-gradient-to-r from-white/10 to-transparent group-hover:opacity-100"></div>
                        <FaCommentDots className="relative" />
                        <span className="relative">Chat</span>
                      </button>

                      <button
                        className="relative flex items-center justify-center gap-2 py-2.5 overflow-hidden text-sm font-semibold text-white transition-all duration-300 shadow-md group rounded-lg bg-gradient-to-r from-sky-500 to-blue-500 hover:from-sky-600 hover:to-blue-600 hover:shadow-lg hover:scale-105"
                        onClick={() => handleContactClick("zalo")}
                      >
                        <div className="absolute inset-0 transition-opacity duration-300 opacity-0 bg-gradient-to-r from-white/10 to-transparent group-hover:opacity-100"></div>
                        <img
                          src="/zalo.png"
                          alt="Zalo"
                          className="relative w-4 h-4"
                          onError={(e) => {
                            e.target.src =
                              "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='white'%3E%3Cpath d='M12 0C5.373 0 0 4.975 0 11.111c0 3.497 1.745 6.616 4.472 8.652V24l4.086-2.242c1.09.301 2.246.464 3.442.464 6.627 0 12-4.974 12-11.111C24 4.975 18.627 0 12 0z'/%3E%3C/svg%3E";
                          }}
                        />
                        <span className="relative">Zalo</span>
                      </button>
                    </div>

                    {/* Quick Messages - Compact Design */}
                    <div className="pt-3 border-t border-gray-100">
                      <p className="mb-2 text-xs font-semibold text-gray-600">
                        Chat ngay với người đăng tin
                      </p>

                      <div className="space-y-2">
                        <div
                          className="flex items-start gap-2 p-2 text-xs text-gray-700 transition-all duration-300 bg-gray-100 rounded-lg cursor-pointer hover:bg-blue-50 hover:border-blue-300 hover:shadow-sm group"
                          onClick={() =>
                            handleSuggestedMessageClick(
                              "Cần hỏi còn không? Tôi muốn hỏi thêm thông tin"
                            )
                          }
                        >
                          <svg
                            className="flex-shrink-0 w-4 h-4 mt-0.5 text-gray-600 group-hover:text-blue-600"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                            />
                          </svg>
                          <span className="flex-1 leading-tight">
                            Cần hỏi còn không? Tôi muốn hỏi thêm thông tin
                          </span>
                        </div>

                        <div
                          className="flex items-start gap-2 p-2 text-xs text-gray-700 transition-all duration-300 bg-gray-100 rounded-lg cursor-pointer hover:bg-blue-50 hover:border-blue-300 hover:shadow-sm group"
                          onClick={() =>
                            handleSuggestedMessageClick(
                              "Gửi cho tôi thêm hình/video nhé!"
                            )
                          }
                        >
                          <svg
                            className="flex-shrink-0 w-4 h-4 mt-0.5 text-gray-600 group-hover:text-blue-600"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                            />
                          </svg>
                          <span className="flex-1 leading-tight">
                            Gửi cho tôi thêm hình/video nhé!
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Property Details Summary Card - GIỮ NGUYÊN */}
                <div className="p-6 mt-4 transition-all duration-300 bg-white shadow-lg rounded-xl hover:shadow-xl animate-fadeInUp animation-delay-200">
                  <h3 className="mb-4 text-lg font-bold">Thông tin tóm tắt</h3>
                  <ul className="space-y-2 text-sm details-list">
                    <li className="flex justify-between">
                      <span className="text-gray-600">Mã tin:</span>
                      <span className="font-medium">BDS{property.MaTTND}</span>
                    </li>
                    <li className="flex justify-between">
                      <span className="text-gray-600">Loại BĐS:</span>
                      <span className="font-medium">
                        {property.LoaiBDS || "Không xác định"}
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span className="text-gray-600">Diện tích:</span>
                      <span className="font-medium">
                        {property.DienTich} m²
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span className="text-gray-600">Giá:</span>
                      <span className="font-medium text-red-600">
                        {formatPrice(property.Gia)}
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span className="text-gray-600">Ngày đăng:</span>
                      <span className="font-medium">
                        {formatDate(property.NgayTao)}
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Share Modal */}
      {showShareModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 animate-fadeIn"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="w-full max-w-md p-6 m-4 bg-white shadow-2xl rounded-xl animate-scaleIn"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-gray-900">
                Chia sẻ tin đăng
              </h3>
              <button
                onClick={() => setShowShareModal(false)}
                className="p-2 text-gray-400 transition-colors rounded-lg hover:bg-gray-100 hover:text-gray-600"
              >
                <FaTimes />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-3 mb-4">
              <button
                onClick={shareToFacebook}
                className="flex flex-col items-center gap-2 p-3 transition-all rounded-lg hover:bg-blue-50 group"
              >
                <div className="flex items-center justify-center w-12 h-12 text-white transition-transform bg-blue-600 rounded-full group-hover:scale-110">
                  <svg
                    className="w-6 h-6"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                  </svg>
                </div>
                <span className="text-xs text-gray-700">Facebook</span>
              </button>
              <button
                onClick={shareToTwitter}
                className="flex flex-col items-center gap-2 p-3 transition-all rounded-lg hover:bg-sky-50 group"
              >
                <div className="flex items-center justify-center w-12 h-12 text-white transition-transform rounded-full bg-sky-500 group-hover:scale-110">
                  <svg
                    className="w-6 h-6"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M23.953 4.57a10 10 0 01-2.825.775 4.958 4.958 0 002.163-2.723c-.951.555-2.005.959-3.127 1.184a4.92 4.92 0 00-8.384 4.482C7.69 8.095 4.067 6.13 1.64 3.162a4.822 4.822 0 00-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 01-2.228-.616v.06a4.923 4.923 0 003.946 4.827 4.996 4.996 0 01-2.212.085 4.936 4.936 0 004.604 3.417 9.867 9.867 0 01-6.102 2.105c-.39 0-.779-.023-1.17-.067a13.995 13.995 0 007.557 2.209c9.053 0 13.998-7.496 13.998-13.985 0-.21 0-.42-.015-.63A9.935 9.935 0 0024 4.59z" />
                  </svg>
                </div>
                <span className="text-xs text-gray-700">Twitter</span>
              </button>
              <button
                onClick={shareToZalo}
                className="flex flex-col items-center gap-2 p-3 transition-all rounded-lg hover:bg-blue-50 group"
              >
                <div className="flex items-center justify-center w-12 h-12 text-white transition-transform bg-blue-500 rounded-full group-hover:scale-110">
                  <svg
                    className="w-6 h-6"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M12 0C5.373 0 0 4.975 0 11.111c0 3.497 1.745 6.616 4.472 8.652V24l4.086-2.242c1.09.301 2.246.464 3.442.464 6.627 0 12-4.974 12-11.111C24 4.975 18.627 0 12 0z" />
                  </svg>
                </div>
                <span className="text-xs text-gray-700">Zalo</span>
              </button>
              <button
                onClick={copyToClipboard}
                className="flex flex-col items-center gap-2 p-3 transition-all rounded-lg hover:bg-gray-100 group"
              >
                <div className="flex items-center justify-center w-12 h-12 text-white transition-transform bg-gray-600 rounded-full group-hover:scale-110">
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
                      d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                    />
                  </svg>
                </div>
                <span className="text-xs text-gray-700">Copy</span>
              </button>
            </div>
            <div className="p-3 rounded-lg bg-gray-50">
              <p className="mb-2 text-xs font-semibold text-gray-700">
                Link chia sẻ
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={window.location.href}
                  readOnly
                  className="flex-1 px-3 py-2 text-sm bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  onClick={copyToClipboard}
                  className={`px-4 py-2 text-sm font-semibold text-white rounded-lg transition-all ${
                    copySuccess
                      ? "bg-green-500"
                      : "bg-blue-600 hover:bg-blue-700"
                  }`}
                >
                  {copySuccess ? "Đã copy!" : "Copy"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Media Viewer */}
      {showFullscreenImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-95 animate-fadeIn"
          onWheel={handleWheel}
        >
          <button
            onClick={closeFullscreen}
            className="absolute z-50 p-2 text-white transition-all rounded-full top-4 right-4 hover:bg-white hover:bg-opacity-20"
          >
            <FaTimes size={32} />
          </button>
          <div className="absolute z-50 px-4 py-2 text-white transform -translate-x-1/2 bg-black rounded-full top-4 left-1/2 bg-opacity-60">
            {fullscreenImageIndex + 1} /{" "}
            {fullscreenMediaType === "property"
              ? mediaItems?.length
              : property.HinhAnhGiayTo?.length}
          </div>

          {/* Zoom Controls */}
          {fullscreenMediaType === "property" &&
            mediaItems[fullscreenImageIndex]?.type === "image" && (
              <div className="absolute z-50 flex flex-col gap-2 right-4 top-20">
                <button
                  onClick={handleZoomIn}
                  disabled={imageZoom >= 3}
                  className="p-3 text-white bg-black rounded-full bg-opacity-60 hover:bg-opacity-80 disabled:opacity-30"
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
                      d="M12 4v16m8-8H4"
                    />
                  </svg>
                </button>
                <button
                  onClick={handleZoomOut}
                  disabled={imageZoom <= 1}
                  className="p-3 text-white bg-black rounded-full bg-opacity-60 hover:bg-opacity-80 disabled:opacity-30"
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
                      d="M20 12H4"
                    />
                  </svg>
                </button>
                <div className="px-3 py-1 text-sm text-center text-white bg-black rounded-full bg-opacity-60">
                  {Math.round(imageZoom * 100)}%
                </div>
              </div>
            )}

          {/* Main Media */}
          <div className="relative flex items-center justify-center w-full h-full px-4 py-20 overflow-hidden">
            {fullscreenMediaType === "property" &&
            mediaItems[fullscreenImageIndex] ? (
              mediaItems[fullscreenImageIndex].type === "image" ? (
                <img
                  src={`${SERVER_URL}${mediaItems[fullscreenImageIndex].url}`}
                  alt="Fullscreen"
                  className={`object-contain max-w-full max-h-full animate-fadeIn transition-transform ${
                    imageZoom > 1 ? "cursor-move" : "cursor-default"
                  }`}
                  style={{
                    transform: `scale(${imageZoom}) translate(${
                      imagePosition.x / imageZoom
                    }px, ${imagePosition.y / imageZoom}px)`,
                    transition: isDragging ? "none" : "transform 0.2s ease-out",
                  }}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  draggable={false}
                  onError={(e) => {
                    e.target.src = "/placeholder.svg?height=800&width=1200";
                  }}
                />
              ) : (
                <video
                  src={`${SERVER_URL}${mediaItems[fullscreenImageIndex].url}`}
                  className="object-contain max-w-full max-h-full animate-fadeIn"
                  controls
                  autoPlay
                />
              )
            ) : (
              <img
                src={`${SERVER_URL}${property.HinhAnhGiayTo[fullscreenImageIndex]}`}
                alt="Doc Fullscreen"
                className={`object-contain max-w-full max-h-full animate-fadeIn transition-transform ${
                  imageZoom > 1 ? "cursor-move" : "cursor-default"
                }`}
                style={{
                  transform: `scale(${imageZoom}) translate(${
                    imagePosition.x / imageZoom
                  }px, ${imagePosition.y / imageZoom}px)`,
                  transition: isDragging ? "none" : "transform 0.2s ease-out",
                }}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                draggable={false}
                onError={(e) => {
                  e.target.src = "/placeholder.svg?height=800&width=1200";
                }}
              />
            )}

            {/* Nav Buttons */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleFullscreenPrev();
                resetZoom();
              }}
              className="absolute p-3 text-white transform -translate-y-1/2 bg-black bg-opacity-50 rounded-full left-4 top-1/2 hover:bg-opacity-80 hover:scale-110"
            >
              <FaChevronLeft size={24} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleFullscreenNext();
                resetZoom();
              }}
              className="absolute p-3 text-white transform -translate-y-1/2 bg-black bg-opacity-50 rounded-full right-4 top-1/2 hover:bg-opacity-80 hover:scale-110"
            >
              <FaChevronRight size={24} />
            </button>
          </div>

          {/* Thumbnails */}
          <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black to-transparent">
            <div className="flex justify-center gap-2 overflow-x-auto">
              {(fullscreenMediaType === "property"
                ? mediaItems
                : property.HinhAnhGiayTo
              )?.map((item, index) => (
                <div
                  key={index}
                  onClick={() => {
                    setFullscreenImageIndex(index);
                    resetZoom();
                  }}
                  className={`relative flex-shrink-0 w-16 h-16 cursor-pointer rounded-lg overflow-hidden border-2 transition-all ${
                    index === fullscreenImageIndex
                      ? "border-blue-500 scale-110"
                      : "border-white border-opacity-50 hover:border-opacity-100"
                  }`}
                >
                  {fullscreenMediaType === "property" ? (
                    item.type === "image" ? (
                      <img
                        src={`${SERVER_URL}${item.url}`}
                        className="object-cover w-full h-full"
                      />
                    ) : (
                      <video
                        src={`${SERVER_URL}${item.url}#t=0.1`}
                        className="object-cover w-full h-full"
                        muted
                      />
                    )
                  ) : (
                    <img
                      src={`${SERVER_URL}${item}`}
                      className="object-cover w-full h-full"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PropertyDetail;
