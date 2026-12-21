-- CreateTable
CREATE TABLE "User" (
    "username" TEXT NOT NULL PRIMARY KEY,
    "profileImage" TEXT,
    "pswHash" TEXT NOT NULL,
    "email" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Plant" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "image" TEXT NOT NULL,
    "imageCopyright" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "temperatureMin" REAL NOT NULL DEFAULT 18.0,
    "temperatureMax" REAL NOT NULL DEFAULT 24.0,
    "targetHumidity" INTEGER NOT NULL DEFAULT 50,
    "lightColor" TEXT NOT NULL DEFAULT '4294198070',
    "lightIntensity" INTEGER NOT NULL DEFAULT 5,
    "lightDuration" TEXT NOT NULL DEFAULT '09:00-19:00',
    "wateringFrequency" INTEGER,
    "waterQuantity" INTEGER NOT NULL,
    "soilMoisture" INTEGER,
    "humidificationFrequency" INTEGER,
    "humidificationDuration" INTEGER,
    "difficultyLevel" INTEGER NOT NULL DEFAULT 3,
    "idSeed" INTEGER,
    "docsArticle" TEXT
);

-- CreateTable
CREATE TABLE "SeedVersion" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "version" INTEGER NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Agrosmart" (
    "macAddress" TEXT NOT NULL PRIMARY KEY,
    "alias" TEXT,
    "username" TEXT NOT NULL,
    "plantID" INTEGER NOT NULL,
    "plantConfig" JSONB NOT NULL,
    CONSTRAINT "Agrosmart_username_fkey" FOREIGN KEY ("username") REFERENCES "User" ("username") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Agrosmart_plantID_fkey" FOREIGN KEY ("plantID") REFERENCES "Plant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Webcam" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "pswHash" TEXT NOT NULL,
    CONSTRAINT "Webcam_username_fkey" FOREIGN KEY ("username") REFERENCES "User" ("username") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Wishlist" (
    "id" INTEGER NOT NULL,
    "username" TEXT NOT NULL,

    PRIMARY KEY ("username", "id"),
    CONSTRAINT "Wishlist_username_fkey" FOREIGN KEY ("username") REFERENCES "User" ("username") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Wishlist_id_fkey" FOREIGN KEY ("id") REFERENCES "Plant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Session" (
    "username" TEXT NOT NULL,
    "token" TEXT NOT NULL PRIMARY KEY,
    "expire" DATETIME NOT NULL,
    CONSTRAINT "Session_username_fkey" FOREIGN KEY ("username") REFERENCES "User" ("username") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "token" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "expire" DATETIME NOT NULL,
    CONSTRAINT "PasswordResetToken_username_fkey" FOREIGN KEY ("username") REFERENCES "User" ("username") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FcmInstallation" (
    "fid" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FcmInstallation_username_fkey" FOREIGN KEY ("username") REFERENCES "User" ("username") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Plant_idSeed_key" ON "Plant"("idSeed");

-- CreateIndex
CREATE INDEX "Agrosmart_username_idx" ON "Agrosmart"("username");

-- CreateIndex
CREATE INDEX "Webcam_username_idx" ON "Webcam"("username");

-- CreateIndex
CREATE INDEX "Wishlist_username_idx" ON "Wishlist"("username");

-- CreateIndex
CREATE INDEX "Wishlist_id_idx" ON "Wishlist"("id");

-- CreateIndex
CREATE INDEX "PasswordResetToken_expire_idx" ON "PasswordResetToken"("expire");

-- CreateIndex
CREATE INDEX "FcmInstallation_username_idx" ON "FcmInstallation"("username");

