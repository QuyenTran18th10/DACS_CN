const express = require("express");
const router = express.Router();
const db = require("../config/db");
const authenticateToken = require("../middleware/authenticateToken");

const upload = require("../middleware/uploadMessage");
const fs = require("fs").promises;
const path = require("path");

const deleteFile = async (filePath) => {
  try {
    if (!filePath) return;

    // Loại bỏ domain nếu có
    const cleanPath = filePath.replace(/^https?:\/\/[^\/]+/, "");

    // Tạo đường dẫn tuyệt đối
    const fullPath = path.join(__dirname, "..", cleanPath);

    console.log("🗑️ Attempting to delete file:", fullPath);

    // Kiểm tra file tồn tại
    await fs.access(fullPath);

    // Xóa file
    await fs.unlink(fullPath);
    console.log("✅ Deleted file:", fullPath);
  } catch (error) {
    if (error.code === "ENOENT") {
      console.log("⚠️ File not found (already deleted?):", filePath);
    } else {
      console.error("❌ Error deleting file:", filePath, error.message);
    }
  }
};

// ==========================================
// API MỚI: Tạo hoặc lấy conversation metadata
// ==========================================
router.post("/conversations", authenticateToken, async (req, res) => {
  try {
    const { user2, propertyId } = req.body;
    const currentUserId = req.user.MaNgDung;

    console.log("API POST /conversations được gọi:", {
      currentUserId,
      user2,
      propertyId,
    });

    if (!user2) {
      return res.status(400).json({ error: "Thiếu thông tin người nhận" });
    }

    // Lấy thông tin user2
    const [users] = await db
      .promise()
      .query(
        "SELECT MaNgDung, HoTen, Email, AnhDaiDien FROM NGUOIDUNG WHERE MaNgDung = ?",
        [user2]
      );

    if (users.length === 0) {
      return res.status(404).json({ error: "Không tìm thấy người dùng" });
    }

    const user = users[0];
    if (user.AnhDaiDien) {
      user.AnhDaiDien = `http://localhost:5000${user.AnhDaiDien}`;
    }

    // Lấy thông tin property (nếu có)
    let property = null;
    if (propertyId) {
      const [properties] = await db
        .promise()
        .query(
          "SELECT MaTTND, TieuDe, Gia, DienTich FROM THONGTINNHADAT WHERE MaTTND = ?",
          [propertyId]
        );
      property = properties[0] || null;
    }

    // Kiểm tra xem đã có tin nhắn giữa 2 người về BĐS này chưa
    let checkQuery, checkParams;
    if (propertyId) {
      checkQuery = `
        SELECT * FROM TINNHAN 
        WHERE ((MaNgMua = ? AND MaNgBan = ?) OR (MaNgMua = ? AND MaNgBan = ?))
        AND MaTTND = ?
        ORDER BY NgayGui DESC LIMIT 1
      `;
      checkParams = [currentUserId, user2, user2, currentUserId, propertyId];
    } else {
      checkQuery = `
        SELECT * FROM TINNHAN 
        WHERE ((MaNgMua = ? AND MaNgBan = ?) OR (MaNgMua = ? AND MaNgBan = ?))
        AND MaTTND IS NULL
        ORDER BY NgayGui DESC LIMIT 1
      `;
      checkParams = [currentUserId, user2, user2, currentUserId];
    }

    const [existingMessages] = await db
      .promise()
      .query(checkQuery, checkParams);

    // Tạo conversationKey để định danh duy nhất
    const conversationKey = propertyId
      ? `${Math.min(currentUserId, user2)}_${Math.max(
          currentUserId,
          user2
        )}_${propertyId}`
      : `${Math.min(currentUserId, user2)}_${Math.max(currentUserId, user2)}`;

    console.log("Trả về conversation metadata:", {
      conversationKey,
      hasMessages: existingMessages.length > 0,
    });

    res.json({
      conversationKey: conversationKey,
      user: user,
      property: property,
      hasMessages: existingMessages.length > 0,
      lastMessage: existingMessages[0] || null,
      unreadCount: 0, // Sẽ tính sau nếu cần
    });
  } catch (error) {
    console.error("Lỗi tạo conversation:", error);
    res.status(500).json({ error: "Lỗi server" });
  }
});

// ==========================================
// API CŨ: Lấy danh sách cuộc trò chuyện
// ==========================================
router.get("/conversations", authenticateToken, async (req, res) => {
  try {
    const userId = req.user.MaNgDung;
    console.log("Đang lấy danh sách cuộc trò chuyện cho người dùng:", userId);

    const sql = `
      SELECT 
        CASE 
          WHEN MaNgMua = ? THEN MaNgBan 
          ELSE MaNgMua 
        END AS OtherUserId,
        MaTTND,
        MAX(NgayGui) AS LastMessageTime,
        COUNT(*) as MessageCount
      FROM TINNHAN 
      WHERE MaNgMua = ? OR MaNgBan = ?
      GROUP BY 
        CASE 
          WHEN MaNgMua = ? THEN MaNgBan 
          ELSE MaNgMua 
        END, 
        MaTTND
      ORDER BY LastMessageTime DESC
    `;

    const [conversations] = await db
      .promise()
      .query(sql, [userId, userId, userId, userId]);

    console.log("Tìm thấy số cuộc trò chuyện thô:", conversations.length);

    if (conversations.length === 0) {
      return res.json([]);
    }

    const conversationsWithDetails = [];

    for (const conv of conversations) {
      try {
        // Lấy thông tin người dùng
        const [userRows] = await db
          .promise()
          .query(
            "SELECT MaNgDung, HoTen, Email, AnhDaiDien FROM NGUOIDUNG WHERE MaNgDung = ?",
            [conv.OtherUserId]
          );

        if (userRows.length === 0) continue;

        const user = userRows[0];
        if (user.AnhDaiDien) {
          user.AnhDaiDien = `http://localhost:5000${user.AnhDaiDien}`;
        }

        // Lấy thông tin bất động sản (nếu có)
        // ✅ LẤY ĐẦY ĐỦ THÔNG TIN PROPERTY
        let property = null;
        if (conv.MaTTND) {
          const [propertyRows] = await db.promise().query(
            `SELECT MaTTND, TieuDe, Gia, DienTich, DiaChi, MoTa 
       FROM THONGTINNHADAT 
       WHERE MaTTND = ?`,
            [conv.MaTTND]
          );

          if (propertyRows.length > 0) {
            property = propertyRows[0];

            // ✅ LẤY HÌNH ẢNH
            const [images] = await db
              .promise()
              .query(`SELECT DuongDanAnh FROM HINHANHBDS WHERE MaTTND = ?`, [
                conv.MaTTND,
              ]);

            property.HinhAnh = images.map((img) => img.DuongDanAnh);

            console.log(`📋 Property ${conv.MaTTND}:`, {
              TieuDe: property.TieuDe,
              Gia: property.Gia,
              DienTich: property.DienTich,
              ImagesCount: property.HinhAnh.length,
            });
          }
        }

        // Lấy tin nhắn cuối cùng
        const [lastMessageRows] = await db.promise().query(
          `SELECT * FROM TINNHAN 
           WHERE ((MaNgMua = ? AND MaNgBan = ?) OR (MaNgMua = ? AND MaNgBan = ?))
           ${conv.MaTTND ? "AND MaTTND = ?" : "AND MaTTND IS NULL"}
           ORDER BY NgayGui DESC 
           LIMIT 1`,
          conv.MaTTND
            ? [userId, conv.OtherUserId, conv.OtherUserId, userId, conv.MaTTND]
            : [userId, conv.OtherUserId, conv.OtherUserId, userId]
        );

        const lastMessage =
          lastMessageRows.length > 0 ? lastMessageRows[0] : null;

        // Đếm tin nhắn chưa đọc (tin nhắn ĐỐI PHƯƠNG gửi cho MÌNH mà chưa đọc)
        const [unreadRows] = await db.promise().query(
          `SELECT COUNT(*) as unreadCount FROM TINNHAN 
          WHERE MaNgBan = ? AND MaNgMua = ? AND TrangThaiDoc = FALSE
          ${conv.MaTTND ? "AND MaTTND = ?" : "AND MaTTND IS NULL"}`,
          conv.MaTTND
            ? [userId, conv.OtherUserId, conv.MaTTND] // Mình là NGƯỜI NHẬN
            : [userId, conv.OtherUserId]
        );

        const unreadCount = unreadRows[0].unreadCount;

        conversationsWithDetails.push({
          user: user,
          property: property,
          lastMessage: lastMessage,
          unreadCount: unreadCount,
        });
      } catch (error) {
        console.error(
          `Lỗi khi xử lý cuộc trò chuyện với user ${conv.OtherUserId}:`,
          error
        );
      }
    }

    console.log(
      "Tổng số cuộc trò chuyện đã xử lý:",
      conversationsWithDetails.length
    );
    res.json(conversationsWithDetails);
  } catch (error) {
    console.error("Lỗi khi lấy danh sách cuộc trò chuyện:", error);
    res
      .status(500)
      .json({ message: "Lỗi server khi lấy danh sách cuộc trò chuyện" });
  }
});

// Lấy tin nhắn giữa hai người dùng
router.get("/:userId", authenticateToken, async (req, res) => {
  try {
    const currentUserId = req.user.MaNgDung;
    const otherUserId = req.params.userId;
    const propertyId = req.query.propertyId;

    console.log(
      `Lấy tin nhắn giữa người dùng ${currentUserId} và ${otherUserId}${
        propertyId ? `, cho bất động sản ${propertyId}` : ""
      }`
    );

    let sql = `
      SELECT * FROM TINNHAN
      WHERE ((MaNgMua = ? AND MaNgBan = ?) OR (MaNgMua = ? AND MaNgBan = ?))
    `;
    const params = [currentUserId, otherUserId, otherUserId, currentUserId];

    if (propertyId) {
      sql += ` AND MaTTND = ?`;
      params.push(propertyId);
    } else {
      sql += ` AND MaTTND IS NULL`;
    }

    sql += ` ORDER BY NgayGui ASC`;

    const [messages] = await db.promise().query(sql, params);

    console.log(`Tìm thấy ${messages.length} tin nhắn`);

    // Đánh dấu tin nhắn là "seen" cho tin nhắn người khác gửi
    if (messages.length > 0) {
      let updateSql = `
        UPDATE TINNHAN 
        SET TrangThaiDoc = TRUE, TrangThaiGui = 'seen'
        WHERE MaNgBan = ? AND MaNgMua = ? AND (TrangThaiDoc = FALSE OR TrangThaiGui != 'seen')
      `;
      const updateParams = [currentUserId, otherUserId];

      if (propertyId) {
        updateSql += ` AND MaTTND = ?`;
        updateParams.push(propertyId);
      } else {
        updateSql += ` AND MaTTND IS NULL`;
      }

      await db.promise().query(updateSql, updateParams);
    }

    res.json(messages);
  } catch (error) {
    console.error("Lỗi khi lấy tin nhắn:", error);
    res.status(500).json({ message: "Lỗi server khi lấy tin nhắn" });
  }
});

router.put("/read/:userId", authenticateToken, async (req, res) => {
  try {
    const currentUserId = req.user.MaNgDung;
    const otherUserId = req.params.userId;
    const propertyId = req.query.propertyId;

    console.log("Đánh dấu đã đọc:", {
      currentUser: currentUserId,
      otherUser: otherUserId,
      property: propertyId,
    });

    let sql = `
      UPDATE TINNHAN 
      SET TrangThaiDoc = TRUE, TrangThaiGui = 'seen'
      WHERE MaNgBan = ? AND MaNgMua = ?
    `;
    const params = [currentUserId, otherUserId];

    if (propertyId) {
      sql += ` AND MaTTND = ?`;
      params.push(propertyId);
    } else {
      sql += ` AND MaTTND IS NULL`;
    }

    const [result] = await db.promise().query(sql, params);

    console.log(`✅ Đã đánh dấu ${result.affectedRows} tin nhắn là đã đọc`);

    res.json({
      success: true,
      affectedRows: result.affectedRows,
    });
  } catch (error) {
    console.error("❌ Lỗi đánh dấu đã đọc:", error);
    res.status(500).json({ message: "Lỗi server" });
  }
});

// Gửi tin nhắn mới (có thể kèm ảnh/video)
router.post(
  "/",
  authenticateToken,
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "video", maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const currentUserId = req.user.MaNgDung;

      // ✅ LẤY DỮ LIỆU TỪ req.body
      const { MaNgBan, MaTTND, NoiDung, ReplyTo } = req.body;

      console.log("Đang gửi tin nhắn:", {
        từ: currentUserId,
        đến: MaNgBan,
        bàiĐăng: MaTTND,
        nộiDung: NoiDung,
        replyTo: ReplyTo,
        files: req.files,
      });

      // ✅ VALIDATE
      if (!MaNgBan || !NoiDung) {
        return res.status(400).json({
          message: "Thiếu thông tin người nhận hoặc nội dung tin nhắn",
        });
      }

      // ✅ XỬ LÝ FILE UPLOAD
      let imagePath = null;
      let videoPath = null;

      if (req.files) {
        if (req.files.image && req.files.image[0]) {
          imagePath = `/uploads/messages/images/${req.files.image[0].filename}`;
        }
        if (req.files.video && req.files.video[0]) {
          videoPath = `/uploads/messages/videos/${req.files.video[0].filename}`;
        }
      }

      // ✅ INSERT VÀO DATABASE
      const sql = `
        INSERT INTO TINNHAN (
          MaNgMua, 
          MaNgBan, 
          MaTTND, 
          NoiDung, 
          ReplyTo, 
          HinhAnh, 
          Video, 
          TrangThaiDoc, 
          TrangThaiGui, 
          NgayGui
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, FALSE, 'sent', NOW())
      `;

      const [result] = await db.promise().query(sql, [
        currentUserId,
        MaNgBan,
        MaTTND || null,
        NoiDung,
        ReplyTo || null, // ✅ ĐÚNG: Dùng ReplyTo từ req.body
        imagePath,
        videoPath,
      ]);

      // ✅ LẤY TIN NHẮN VỪA TẠO
      const [newMessage] = await db
        .promise()
        .query("SELECT * FROM TINNHAN WHERE MaTN = ?", [result.insertId]);

      console.log("✅ Tin nhắn đã được tạo:", newMessage[0]);

      // ✅ TRẢ VỀ TIN NHẮN
      return res.status(201).json(newMessage[0]);
    } catch (error) {
      console.error("❌ Lỗi khi gửi tin nhắn:", error);
      return res.status(500).json({
        message: "Lỗi server khi gửi tin nhắn",
        error: error.message,
      });
    }
  }
);

// ✅ XÓA CUỘC TRÒ CHUYỆN - CẬP NHẬT ĐỂ XÓA FILE
router.delete("/conversation/:userId", authenticateToken, async (req, res) => {
  try {
    const currentUserId = req.user.MaNgDung;
    const otherUserId = parseInt(req.params.userId);
    const propertyId = req.query.propertyId
      ? parseInt(req.query.propertyId)
      : null;

    console.log("🗑️ Deleting conversation:", {
      currentUserId,
      otherUserId,
      propertyId,
    });

    // ✅ 1. LẤY DANH SÁCH TIN NHẮN CÓ FILE
    let query = `
      SELECT MaTN, HinhAnh, Video 
      FROM TINNHAN 
      WHERE ((MaNgMua = ? AND MaNgBan = ?) OR (MaNgMua = ? AND MaNgBan = ?))
    `;
    const params = [currentUserId, otherUserId, otherUserId, currentUserId];

    if (propertyId) {
      query += " AND MaTTND = ?";
      params.push(propertyId);
    } else {
      query += " AND MaTTND IS NULL";
    }

    const [messages] = await db.promise().query(query, params);

    console.log(`📋 Found ${messages.length} messages to delete`);

    // ✅ 2. XÓA TẤT CẢ FILE MEDIA
    const deletePromises = [];

    for (const msg of messages) {
      if (msg.HinhAnh) {
        deletePromises.push(deleteFile(msg.HinhAnh));
      }
      if (msg.Video) {
        deletePromises.push(deleteFile(msg.Video));
      }
    }

    if (deletePromises.length > 0) {
      console.log(`🗑️ Deleting ${deletePromises.length} files...`);
      await Promise.all(deletePromises);
    }

    // ✅ 3. XÓA DATABASE
    let deleteSql = `
      DELETE FROM TINNHAN 
      WHERE ((MaNgMua = ? AND MaNgBan = ?) OR (MaNgMua = ? AND MaNgBan = ?))
    `;
    const deleteParams = [
      currentUserId,
      otherUserId,
      otherUserId,
      currentUserId,
    ];

    if (propertyId) {
      deleteSql += " AND MaTTND = ?";
      deleteParams.push(propertyId);
    } else {
      deleteSql += " AND MaTTND IS NULL";
    }

    await db.promise().query(deleteSql, deleteParams);

    console.log("✅ Conversation deleted successfully");

    res.json({
      success: true,
      message: "Đã xóa cuộc trò chuyện và tất cả file media",
      deletedFiles: deletePromises.length,
    });
  } catch (error) {
    console.error("❌ Error deleting conversation:", error);
    res.status(500).json({
      success: false,
      message: "Lỗi khi xóa cuộc trò chuyện",
      error: error.message,
    });
  }
});

module.exports = router;
