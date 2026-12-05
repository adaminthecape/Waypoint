package com.adam.agent_pipeline

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object SecureKeystore {
  private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
  private const val KEY_ALIAS = "agent_pipeline_master_key"
  private const val PREFS_NAME = "agent_pipeline_secure_secrets"
  private const val TRANSFORMATION = "AES/GCM/NoPadding"
  private const val GCM_TAG_LENGTH_BITS = 128

  @Synchronized
  private fun getOrCreateSecretKey(): SecretKey {
    val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
    if (keyStore.containsAlias(KEY_ALIAS)) {
      val entry = keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry
      if (entry != null) {
        return entry.secretKey
      }
    }

    val keyGenerator = KeyGenerator.getInstance(
      KeyProperties.KEY_ALGORITHM_AES,
      KEYSTORE_PROVIDER
    )
    val spec = KeyGenParameterSpec.Builder(
      KEY_ALIAS,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build()
    keyGenerator.init(spec)
    return keyGenerator.generateKey()
  }

  @JvmStatic
  @Synchronized
  fun getSecret(context: Context, key: String): String? {
    val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val encoded = prefs.getString(key, null) ?: return null
    val combined = Base64.decode(encoded, Base64.NO_WRAP)
    if (combined.size < 2) {
      return null
    }
    val ivLen = combined[0].toInt() and 0xFF
    if (combined.size <= 1 + ivLen) {
      return null
    }
    val iv = combined.copyOfRange(1, 1 + ivLen)
    val ciphertext = combined.copyOfRange(1 + ivLen, combined.size)

    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
    val plaintext = cipher.doFinal(ciphertext)
    return String(plaintext, Charsets.UTF_8)
  }

  @JvmStatic
  @Synchronized
  fun setSecret(context: Context, key: String, value: String) {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
    val iv = cipher.iv
    val ciphertext = cipher.doFinal(value.toByteArray(Charsets.UTF_8))

    val combined = ByteArray(1 + iv.size + ciphertext.size)
    combined[0] = iv.size.toByte()
    System.arraycopy(iv, 0, combined, 1, iv.size)
    System.arraycopy(ciphertext, 0, combined, 1 + iv.size, ciphertext.size)

    val encoded = Base64.encodeToString(combined, Base64.NO_WRAP)
    val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    check(prefs.edit().putString(key, encoded).commit()) {
      "Failed to persist encrypted secret for $key"
    }
  }

  @JvmStatic
  @Synchronized
  fun deleteSecret(context: Context, key: String) {
    val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().remove(key).commit()
  }
}
