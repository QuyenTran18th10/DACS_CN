"use client"

import { useEffect, useState, useCallback } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import { FaSpinner, FaCheckCircle, FaTimes, FaSignOutAlt } from "react-icons/fa"
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { useAuth } from "../context/AuthContext";
// Hook tùy chỉnh để xử lý đăng xuất
const useAuthActions = () => {
  const navigate = useNavigate()
  const { logout } = useAuth();
  const handleLogout = async () => {
    try {
      await logout();
      toast.success("Đăng xuất thành công!");
      navigate("/");
    } catch (error) {
      toast.error("Đăng xuất thất bại. Vui lòng thử lại.");
    }
  };

  return { handleLogout }
}

const MoMoCallback = () => {
  const [status, setStatus] = useState("loading") // loading, success, error
  const [message, setMessage] = useState("")
  const navigate = useNavigate()
  const location = useLocation()
  const { handleLogout } = useAuthActions() // Sử dụng hook đăng xuất

  useEffect(() => {
    const queryParams = new URLSearchParams(location.search)
    const resultCode = queryParams.get("resultCode")
    const orderId = queryParams.get("orderId")

    if (resultCode === "0") {
      setStatus("success")
      setMessage("Thanh toán thành công! Để áp dụng ưu đãi nâng cấp, vui lòng Đăng xuất và Đăng nhập lại.")
    } else {
      setStatus("error")
      // Thêm logic xử lý resultCode chi tiết nếu cần (ví dụ: 1000 = bị hủy)
      setMessage("Thanh toán thất bại hoặc bị hủy. Vui lòng thử lại sau.")

      // Tự động chuyển hướng về trang hồ sơ sau 3 giây nếu thất bại
      setTimeout(() => {
        navigate("/ho-so")
      }, 3000)
    }
  }, [location, navigate])

  return (
    <div className="flex items-center justify-center min-h-screen p-4 bg-gray-100">
      <div className="w-full max-w-md p-8 text-center bg-white rounded-2xl shadow-2xl space-y-6 animate-fadeIn">

        {/* Loading State */}
        {status === "loading" && (
          <>
            <FaSpinner className="mx-auto text-pink-500 animate-spin" size={50} />
            <h2 className="text-2xl font-bold text-gray-800">Đang xử lý thanh toán...</h2>
            <p className="text-gray-500">Vui lòng không đóng trình duyệt.</p>
          </>
        )}

        {/* Success State */}
        {status === "success" && (
          <>
            <FaCheckCircle className="mx-auto text-green-500 animate-scaleIn" size={50} />
            <h2 className="text-3xl font-extrabold text-green-700">Thanh toán thành công!</h2>
            <p className="text-lg text-gray-600 font-medium leading-relaxed">{message}</p>
            <button
              className="flex items-center justify-center w-full px-6 py-3 mt-6 text-lg font-bold text-white transition-all duration-300 bg-pink-500 rounded-xl shadow-lg hover:bg-pink-600 hover:shadow-xl active:scale-95"
              onClick={handleLogout}
            >
              <FaSignOutAlt className="mr-2" /> Đăng xuất để apply
            </button>
          </>
        )}

        {/* Error State */}
        {status === "error" && (
          <>
            <FaTimes className="mx-auto text-red-500 animate-scaleIn" size={50} />
            <h2 className="text-3xl font-extrabold text-red-700">Thanh toán thất bại</h2>
            <p className="text-lg text-gray-600 font-medium leading-relaxed">{message}</p>
            <p className="text-sm font-semibold text-gray-500 redirect-message">Đang chuyển hướng về trang cá nhân...</p>
            <button
              className="w-full px-6 py-3 mt-4 text-sm font-bold text-gray-700 transition-all duration-300 bg-gray-200 rounded-xl hover:bg-gray-300 active:scale-95"
              onClick={() => navigate("/ho-so")}
            >
              Quay về trang cá nhân
            </button>
          </>
        )}

      </div>
    </div>
  )
}

export default MoMoCallback